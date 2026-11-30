import {
  ActionRegistry,
  AssistantEngine,
  ModelOutputError,
  PERMISSIONS,
  UsageMeter,
  createEmptySession,
  defineAction,
  parseModelExtraction,
  type EngineContext,
} from '@erp-intent/core';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import {
  OPENAI_EXTRACTION_JSON_SCHEMA,
  OpenAICompatibleAdapterError,
  OpenAICompatibleModelAdapter,
} from './index.js';

function createSalesRegistry(): ActionRegistry {
  const registry = new ActionRegistry();
  registry.register(
    defineAction({
      id: 'sales.create',
      module: 'sales',
      kind: 'mutation',
      requiredPermission: 'sales.create',
      description: 'Crear orden de venta.',
      examples: ['crea una orden de venta para Ana con 2 termos'],
      sections: [
        { id: 'cliente', label: 'Cliente' },
        { id: 'detalle', label: 'Productos' },
      ],
      fields: [
        {
          key: 'customer',
          label: 'Cliente',
          section: 'cliente',
          type: 'entityRef',
          entity: 'customer',
          required: true,
        },
        {
          key: 'lines',
          label: 'Líneas de venta',
          section: 'detalle',
          type: 'lineItems',
          entity: 'product',
          required: true,
        },
      ],
      draftSchema: z.object({
        customer: z.string().min(1),
        lines: z
          .array(z.object({ productId: z.string().min(1), quantity: z.number().int().positive() }))
          .min(1),
      }),
    }),
  );
  return registry;
}

describe('OpenAICompatibleModelAdapter', () => {
  const registry = createSalesRegistry();
  const catalog = registry.toCatalog(registry.list());

  it('rejects empty baseUrl or model', () => {
    expect(
      () => new OpenAICompatibleModelAdapter({ baseUrl: '  ', model: 'gpt-4o-mini' }),
    ).toThrow(RangeError);
    expect(
      () =>
        new OpenAICompatibleModelAdapter({
          baseUrl: 'https://api.openai.com/v1',
          model: '  ',
        }),
    ).toThrow(RangeError);
  });

  it('sends Authorization header and strict json_schema and parses recorded response', async () => {
    let capturedUrl = '';
    let capturedInit: RequestInit | undefined;

    const adapter = new OpenAICompatibleModelAdapter({
      baseUrl: 'https://api.groq.com/openai/v1/',
      model: 'llama-3.3-70b-versatile',
      apiKey: 'groq-secret-key',
      fetchImpl: async (input, init) => {
        capturedUrl = String(input);
        capturedInit = init;
        return new Response(
          JSON.stringify({
            choices: [
              {
                message: {
                  content: JSON.stringify({
                    intent: 'start_action',
                    actionId: 'sales.create',
                    candidateActionIds: null,
                    fields: [],
                    mentions: [
                      { field: 'customer', text: 'Ana', quantity: null },
                      { field: 'lines', text: 'termos', quantity: 2 },
                    ],
                    timeExpression: null,
                    targetSection: null,
                  }),
                },
              },
            ],
            usage: { prompt_tokens: 300, completion_tokens: 55 },
          }),
          { status: 200 },
        );
      },
    });

    const response = await adapter.extract({
      utterance: 'crea una orden de venta para Ana con 2 termos',
      catalog,
      locale: 'es',
    });

    expect(capturedUrl).toBe('https://api.groq.com/openai/v1/chat/completions');
    expect(capturedInit?.headers).toEqual({
      'Content-Type': 'application/json',
      Authorization: 'Bearer groq-secret-key',
    });

    const body = JSON.parse(String(capturedInit?.body)) as {
      response_format: {
        type: string;
        json_schema: { name: string; strict: boolean; schema: unknown };
      };
    };
    expect(body.response_format).toEqual({
      type: 'json_schema',
      json_schema: {
        name: 'erp_extraction',
        strict: true,
        schema: OPENAI_EXTRACTION_JSON_SCHEMA,
      },
    });

    expect(parseModelExtraction(response.extraction)).toEqual({
      intent: 'start_action',
      actionId: 'sales.create',
      fields: {},
      mentions: [
        { field: 'customer', text: 'Ana' },
        { field: 'lines', text: 'termos', quantity: 2 },
      ],
    });
    expect(response.usage).toEqual({
      inputTokens: 300,
      outputTokens: 55,
      estimated: false,
    });
  });

  it('supports local Ollama without apiKey using json_object mode and estimates tokens when usage is absent', async () => {
    let capturedInit: RequestInit | undefined;

    const adapter = new OpenAICompatibleModelAdapter({
      baseUrl: 'http://localhost:11434/v1',
      model: 'qwen2.5:7b',
      responseFormat: 'json_object',
      fetchImpl: async (_input, init) => {
        capturedInit = init;
        return new Response(
          JSON.stringify({
            choices: [
              {
                message: {
                  content: JSON.stringify({
                    intent: 'unknown',
                    fields: {},
                    mentions: [],
                  }),
                },
              },
            ],
          }),
          { status: 200 },
        );
      },
    });

    const response = await adapter.extract({
      utterance: 'hola',
      catalog,
      locale: 'es',
    });

    expect(capturedInit?.headers).toEqual({ 'Content-Type': 'application/json' });
    const body = JSON.parse(String(capturedInit?.body)) as { response_format: { type: string } };
    expect(body.response_format).toEqual({ type: 'json_object' });
    expect(response.usage.estimated).toBe(true);
    expect(response.usage.inputTokens).toBeGreaterThan(0);
  });

  it('throws OpenAICompatibleAdapterError on HTTP errors without leaking apiKey and ModelOutputError on bad payloads', async () => {
    const authFailAdapter = new OpenAICompatibleModelAdapter({
      baseUrl: 'https://api.openai.com/v1',
      model: 'gpt-4o-mini',
      apiKey: 'sk-secret-xyz',
      fetchImpl: async () => new Response('unauthorized', { status: 401 }),
    });

    let caught: unknown;
    try {
      await authFailAdapter.extract({ utterance: 'hola', catalog, locale: 'es' });
    } catch (error) {
      caught = error;
    }

    expect(caught).toBeInstanceOf(OpenAICompatibleAdapterError);
    if (caught instanceof OpenAICompatibleAdapterError) {
      expect(caught.statusCode).toBe(401);
      expect(caught.message).not.toContain('sk-secret-xyz');
    }

    const badJsonAdapter = new OpenAICompatibleModelAdapter({
      baseUrl: 'http://localhost:11434/v1',
      model: 'qwen2.5:7b',
      fetchImpl: async () =>
        new Response(JSON.stringify({ choices: [{ message: { content: 'not-json' } }] }), {
          status: 200,
        }),
    });
    await expect(
      badJsonAdapter.extract({ utterance: 'hola', catalog, locale: 'es' }),
    ).rejects.toThrow(ModelOutputError);
  });

  it('integrates end-to-end with AssistantEngine for sales order with mentions', async () => {
    const adapter = new OpenAICompatibleModelAdapter({
      baseUrl: 'http://localhost:11434/v1',
      model: 'qwen2.5:7b',
      fetchImpl: async () =>
        new Response(
          JSON.stringify({
            choices: [
              {
                message: {
                  content: JSON.stringify({
                    intent: 'start_action',
                    actionId: 'sales.create',
                    candidateActionIds: null,
                    fields: [],
                    mentions: [
                      { field: 'customer', text: 'Ana', quantity: null },
                      { field: 'lines', text: 'termos', quantity: 2 },
                    ],
                    timeExpression: null,
                    targetSection: null,
                  }),
                },
              },
            ],
            usage: { prompt_tokens: 240, completion_tokens: 48 },
          }),
          { status: 200 },
        ),
    });

    const meter = new UsageMeter({ generateKey: () => 'oai-1', now: () => 1 });
    const engine = new AssistantEngine({
      registry,
      adapter,
      entities: {
        list: (kind) =>
          kind === 'customer'
            ? [{ id: 'cust-1', kind: 'customer', label: 'Ana Martínez' }]
            : [{ id: 'prod-1', kind: 'product', label: 'Termo acero 1L', code: 'TER-001' }],
      },
      meter,
      handler: { run: (_id, values) => values },
    });

    const ctx: EngineContext = {
      tenant: { tenantId: 'demo', plan: 'PROMO_INCLUDED' },
      user: { userId: 'ana', permissions: PERMISSIONS },
      now: new Date('2026-11-27T18:00:00-06:00'),
    };

    const step1 = await engine.handle(
      { type: 'text', text: 'crea una orden de venta para Ana con 2 termos' },
      createEmptySession(),
      ctx,
    );
    expect(step1.turn.status).toBe('ready_to_confirm');

    const step2 = await engine.handle({ type: 'confirm' }, step1.session, ctx);
    expect(step2.turn.status).toBe('executed');
    if (step2.turn.status === 'executed') {
      expect(step2.turn.data).toEqual({
        customer: 'cust-1',
        lines: [{ productId: 'prod-1', quantity: 2 }],
      });
    }
  });

  it('invokes default globalThis.fetch without binding this to the adapter instance', async () => {
    const originalFetch = globalThis.fetch;
    globalThis.fetch = async function (this: unknown): ReturnType<typeof fetch> {
      if (this !== undefined && this !== globalThis) {
        throw new TypeError("Failed to execute 'fetch' on 'Window': Illegal invocation");
      }
      return new Response(
        JSON.stringify({
          choices: [
            {
              message: {
                content: JSON.stringify({
                  intent: 'start_action',
                  actionId: 'sales.create',
                  fields: [],
                  mentions: [{ field: 'customer', text: 'Ana' }],
                }),
              },
            },
          ],
        }),
        { status: 200 },
      );
    };

    try {
      const adapter = new OpenAICompatibleModelAdapter({
        baseUrl: 'http://localhost:11434/v1',
        model: 'qwen2.5:7b',
      });
      const response = await adapter.extract({
        utterance: 'orden de venta para Ana',
        catalog,
        locale: 'es',
      });
      expect(parseModelExtraction(response.extraction).intent).toBe('start_action');
    } finally {
      globalThis.fetch = originalFetch;
    }
  });
});
