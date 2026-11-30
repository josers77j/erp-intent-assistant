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
  GEMINI_EXTRACTION_SCHEMA,
  GeminiAdapterError,
  GeminiModelAdapter,
  listGeminiModels,
} from './index.js';

function createSupplierRegistry(): ActionRegistry {
  const registry = new ActionRegistry();
  registry.register(
    defineAction({
      id: 'suppliers.create',
      module: 'suppliers',
      kind: 'mutation',
      requiredPermission: 'suppliers.create',
      description: 'Crear proveedor.',
      examples: ['crear proveedor X'],
      sections: [
        { id: 'general', label: 'General' },
        { id: 'fiscal', label: 'Fiscal' },
      ],
      fields: [
        { key: 'name', label: 'Nombre', section: 'general', type: 'string', required: true },
        {
          key: 'status',
          label: 'Estado',
          section: 'general',
          type: 'enum',
          required: true,
          enumValues: [
            { value: 'active', label: 'Activo' },
            { value: 'inactive', label: 'Inactivo' },
          ],
        },
        {
          key: 'isTaxpayer',
          label: '¿Es contribuyente?',
          section: 'fiscal',
          type: 'boolean',
          required: true,
        },
        { key: 'email', label: 'Correo', section: 'general', type: 'email', required: true },
      ],
      draftSchema: z.object({
        name: z.string().min(1),
        status: z.enum(['active', 'inactive']),
        isTaxpayer: z.boolean(),
        email: z.string().email(),
      }),
      conditionalRules: [
        {
          id: 'supplier.isTaxpayer',
          question: '¿Es contribuyente?',
          field: 'isTaxpayer',
          options: [
            { value: true, label: 'Sí' },
            { value: false, label: 'No' },
          ],
          isPending: (draft) => draft.isTaxpayer === undefined,
          requiredFieldsFor: (): readonly never[] => [],
        },
      ],
    }),
  );
  return registry;
}

describe('GeminiModelAdapter', () => {
  const registry = createSupplierRegistry();
  const catalog = registry.toCatalog(registry.list());

  it('rejects empty apiKey', () => {
    expect(() => new GeminiModelAdapter({ apiKey: '   ' })).toThrow(RangeError);
  });

  it('sends x-goog-api-key header, thinkingBudget: 0, and responseSchema, and parses recorded response', async () => {
    let capturedUrl = '';
    let capturedInit: RequestInit | undefined;

    const fakeFetch: typeof fetch = async (input, init) => {
      capturedUrl = String(input);
      capturedInit = init;
      return new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: JSON.stringify({
                      intent: 'start_action',
                      actionId: 'suppliers.create',
                      fields: [
                        { key: 'name', value: 'Proveedor X' },
                        { key: 'status', value: 'Activo' },
                        { key: 'email', value: 'ventas@x.com' },
                      ],
                      mentions: [],
                    }),
                  },
                ],
              },
            },
          ],
          usageMetadata: {
            promptTokenCount: 210,
            candidatesTokenCount: 45,
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    };

    const adapter = new GeminiModelAdapter({
      apiKey: 'secret-gemini-key',
      fetchImpl: fakeFetch,
    });

    const response = await adapter.extract({
      utterance: 'crear proveedor X, correo ventas@x.com, activo',
      catalog,
      locale: 'es',
    });

    expect(capturedUrl).toBe(
      'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-lite:generateContent',
    );
    expect(capturedUrl).not.toContain('secret-gemini-key');
    expect(capturedInit?.headers).toEqual({
      'Content-Type': 'application/json',
      'x-goog-api-key': 'secret-gemini-key',
    });

    const parsedBody = JSON.parse(String(capturedInit?.body)) as {
      generationConfig: {
        responseMimeType: string;
        responseSchema: unknown;
        thinkingConfig: { thinkingBudget: number };
      };
    };
    expect(parsedBody.generationConfig.thinkingConfig).toEqual({ thinkingBudget: 0 });
    expect(parsedBody.generationConfig.responseMimeType).toBe('application/json');
    expect(parsedBody.generationConfig.responseSchema).toEqual(GEMINI_EXTRACTION_SCHEMA);

    expect(parseModelExtraction(response.extraction)).toEqual({
      intent: 'start_action',
      actionId: 'suppliers.create',
      fields: {
        name: 'Proveedor X',
        status: 'Activo',
        email: 'ventas@x.com',
      },
      mentions: [],
    });
    expect(response.usage).toEqual({
      inputTokens: 210,
      outputTokens: 45,
      estimated: false,
    });
  });

  it('falls back to estimated tokens when usageMetadata is missing', async () => {
    const adapter = new GeminiModelAdapter({
      apiKey: 'key-123',
      fetchImpl: async () =>
        new Response(
          JSON.stringify({
            candidates: [
              {
                content: {
                  parts: [{ text: JSON.stringify({ intent: 'unknown', fields: [], mentions: [] }) }],
                },
              },
            ],
          }),
          { status: 200 },
        ),
    });

    const response = await adapter.extract({
      utterance: 'hola',
      catalog,
      locale: 'es',
    });

    expect(response.usage.estimated).toBe(true);
    expect(response.usage.inputTokens).toBeGreaterThan(0);
    expect(response.usage.outputTokens).toBeGreaterThan(0);
  });

  it('throws GeminiAdapterError on HTTP failures without leaking apiKey', async () => {
    const adapter = new GeminiModelAdapter({
      apiKey: 'super-secret-token',
      fetchImpl: async () => new Response('rate limited', { status: 429 }),
    });

    let caught: unknown;
    try {
      await adapter.extract({ utterance: 'crear proveedor', catalog, locale: 'es' });
    } catch (error) {
      caught = error;
    }

    expect(caught).toBeInstanceOf(GeminiAdapterError);
    if (caught instanceof GeminiAdapterError) {
      expect(caught.statusCode).toBe(429);
      expect(caught.message).not.toContain('super-secret-token');
    }
  });

  it('throws ModelOutputError on invalid JSON or empty candidates', async () => {
    const badJsonAdapter = new GeminiModelAdapter({
      apiKey: 'key',
      fetchImpl: async () =>
        new Response(
          JSON.stringify({
            candidates: [{ content: { parts: [{ text: '{not json' }] } }],
          }),
          { status: 200 },
        ),
    });
    await expect(
      badJsonAdapter.extract({ utterance: 'hola', catalog, locale: 'es' }),
    ).rejects.toThrow(ModelOutputError);

    const emptyAdapter = new GeminiModelAdapter({
      apiKey: 'key',
      fetchImpl: async () => new Response(JSON.stringify({ candidates: [] }), { status: 200 }),
    });
    await expect(
      emptyAdapter.extract({ utterance: 'hola', catalog, locale: 'es' }),
    ).rejects.toThrow(ModelOutputError);
  });

  it('integrates end-to-end with AssistantEngine using recorded Gemini response', async () => {
    const adapter = new GeminiModelAdapter({
      apiKey: 'key',
      fetchImpl: async () =>
        new Response(
          JSON.stringify({
            candidates: [
              {
                content: {
                  parts: [
                    {
                      text: JSON.stringify({
                        intent: 'start_action',
                        actionId: 'suppliers.create',
                        fields: [
                          { key: 'name', value: 'Proveedor X' },
                          { key: 'status', value: 'Activo' },
                          { key: 'email', value: 'ventas@x.com' },
                        ],
                        mentions: [],
                      }),
                    },
                  ],
                },
              },
            ],
            usageMetadata: { promptTokenCount: 180, candidatesTokenCount: 35 },
          }),
          { status: 200 },
        ),
    });

    const meter = new UsageMeter({ generateKey: () => 'gem-1', now: () => 1 });
    const engine = new AssistantEngine({
      registry,
      adapter,
      entities: { list: () => [] },
      meter,
      handler: { run: (_id, values) => ({ saved: values }) },
    });

    const ctx: EngineContext = {
      tenant: { tenantId: 'demo', plan: 'PROMO_INCLUDED' },
      user: { userId: 'ana', permissions: PERMISSIONS },
      now: new Date('2026-11-27T18:00:00-06:00'),
    };

    const step1 = await engine.handle(
      { type: 'text', text: 'crear proveedor X, correo ventas@x.com, activo' },
      createEmptySession(),
      ctx,
    );
    expect(step1.turn.status).toBe('needs_choice');

    const step2 = await engine.handle({ type: 'choice', value: false }, step1.session, ctx);
    expect(step2.turn.status).toBe('ready_to_confirm');

    const step3 = await engine.handle({ type: 'confirm' }, step2.session, ctx);
    expect(step3.turn.status).toBe('executed');
    expect(meter.summary().credits).toBe(1);
  });

  it('invokes default globalThis.fetch without binding this to the adapter instance', async () => {
    const originalFetch = globalThis.fetch;
    globalThis.fetch = async function (this: unknown): ReturnType<typeof fetch> {
      if (this !== undefined && this !== globalThis) {
        throw new TypeError("Failed to execute 'fetch' on 'Window': Illegal invocation");
      }
      return new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: JSON.stringify({
                      intent: 'start_action',
                      actionId: 'suppliers.create',
                      fields: [{ key: 'name', value: 'Proveedor Browser' }],
                      mentions: [],
                    }),
                  },
                ],
              },
            },
          ],
        }),
        { status: 200 },
      );
    };

    try {
      const adapter = new GeminiModelAdapter({ apiKey: 'test-key' });
      const response = await adapter.extract({
        utterance: 'crear proveedor',
        catalog,
        locale: 'es',
      });
      expect(parseModelExtraction(response.extraction).intent).toBe('start_action');
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it('omits thinkingConfig for non-2.5 models', async () => {
    let capturedBody = '';
    const adapter = new GeminiModelAdapter({
      apiKey: 'key-123',
      model: 'gemini-3.1-flash-lite',
      fetchImpl: async (_input, init) => {
        capturedBody = String(init?.body ?? '');
        return new Response(
          JSON.stringify({
            candidates: [
              {
                content: {
                  parts: [{ text: JSON.stringify({ intent: 'unknown', fields: [], mentions: [] }) }],
                },
              },
            ],
          }),
          { status: 200 },
        );
      },
    });

    await adapter.extract({ utterance: 'hola', catalog, locale: 'es' });
    const parsed = z
      .object({
        generationConfig: z.object({
          thinkingConfig: z.unknown().optional(),
        }),
      })
      .parse(JSON.parse(capturedBody));
    expect(parsed.generationConfig.thinkingConfig).toBeUndefined();
  });

  it('lists and sorts compatible Gemini models using x-goog-api-key', async () => {
    let capturedUrl = '';
    let capturedHeaders: HeadersInit | undefined;

    const models = await listGeminiModels({
      apiKey: 'my-secret-gemini-key',
      fetchImpl: async (input, init) => {
        capturedUrl = String(input);
        capturedHeaders = init?.headers;
        return new Response(
          JSON.stringify({
            models: [
              {
                name: 'models/gemini-2.5-pro',
                displayName: 'Gemini 2.5 Pro',
                supportedGenerationMethods: ['generateContent'],
              },
              {
                name: 'models/text-embedding-004',
                displayName: 'Text Embedding',
                supportedGenerationMethods: ['embedContent'],
              },
              {
                name: 'models/imagen-3.0-generate-002',
                displayName: 'Imagen 3',
                supportedGenerationMethods: ['generateContent'],
              },
              {
                name: 'models/gemini-3.1-flash-lite',
                displayName: 'Gemini 3.1 Flash-Lite',
                supportedGenerationMethods: ['generateContent'],
              },
              {
                name: 'models/gemini-2.5-flash',
                displayName: 'Gemini 2.5 Flash',
                supportedGenerationMethods: ['generateContent'],
              },
              {
                name: 'models/gemini-2.5-flash-lite',
                displayName: 'Gemini 2.5 Flash-Lite',
                supportedGenerationMethods: ['generateContent'],
              },
              {
                name: 'models/gemini-4-hydrogen',
                displayName: 'Gemini 4 Hydrogen',
                supportedGenerationMethods: ['generateContent'],
              },
              {
                name: 'models/gemma-4-27b-it',
                displayName: 'Gemma 4 27B',
                supportedGenerationMethods: ['generateContent'],
              },
            ],
          }),
          { status: 200 },
        );
      },
    });

    expect(capturedUrl).toBe('https://generativelanguage.googleapis.com/v1beta/models?pageSize=100');
    expect(capturedUrl).not.toContain('my-secret-gemini-key');
    expect(capturedHeaders).toEqual({ 'x-goog-api-key': 'my-secret-gemini-key' });
    expect(models).toEqual([
      {
        id: 'gemini-3.1-flash-lite',
        displayName: 'Gemini 3.1 Flash-Lite',
        freeTierCandidate: true,
      },
      {
        id: 'gemini-2.5-flash-lite',
        displayName: 'Gemini 2.5 Flash-Lite',
        freeTierCandidate: true,
      },
      {
        id: 'gemini-2.5-flash',
        displayName: 'Gemini 2.5 Flash',
        freeTierCandidate: true,
      },
      {
        id: 'gemini-4-hydrogen',
        displayName: 'Gemini 4 Hydrogen',
        freeTierCandidate: true,
      },
      {
        id: 'gemma-4-27b-it',
        displayName: 'Gemma 4 27B',
        freeTierCandidate: true,
      },
      {
        id: 'gemini-2.5-pro',
        displayName: 'Gemini 2.5 Pro',
        freeTierCandidate: false,
      },
    ]);
  });

  it('throws GeminiAdapterError with HTTP status when listGeminiModels fails without leaking apiKey', async () => {
    let caught: unknown;
    try {
      await listGeminiModels({
        apiKey: 'secret-key-xyz',
        fetchImpl: async () => new Response('forbidden', { status: 403 }),
      });
    } catch (error) {
      caught = error;
    }

    expect(caught).toBeInstanceOf(GeminiAdapterError);
    if (caught instanceof GeminiAdapterError) {
      expect(caught.statusCode).toBe(403);
      expect(caught.message).not.toContain('secret-key-xyz');
    }
  });
});
