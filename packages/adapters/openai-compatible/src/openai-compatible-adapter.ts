import {
  ModelOutputError,
  buildExtractionSystemPrompt,
  estimateTokens,
  normalizeWireExtraction,
  type ExtractionRequest,
  type ExtractionResponse,
  type ModelAdapter,
  type ModelUsage,
} from '@erp-intent/core';
import { OPENAI_EXTRACTION_JSON_SCHEMA } from './schema.js';

export type OpenAIResponseFormatMode = 'json_schema' | 'json_object';

export interface OpenAICompatibleAdapterOptions {
  readonly baseUrl: string;
  readonly model: string;
  readonly apiKey?: string;
  readonly responseFormat?: OpenAIResponseFormatMode;
  readonly fetchImpl?: typeof fetch;
}

export class OpenAICompatibleAdapterError extends Error {
  readonly statusCode?: number;

  constructor(message: string, statusCode?: number) {
    super(message);
    this.name = 'OpenAICompatibleAdapterError';
    if (statusCode !== undefined) {
      this.statusCode = statusCode;
    }
  }
}

function isNonNegativeInt(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && Number.isInteger(value) && value >= 0;
}

function isPlainObject(value: unknown): value is Readonly<Record<string, unknown>> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function extractChoiceContent(payload: unknown): string {
  if (!isPlainObject(payload)) {
    throw new ModelOutputError('OpenAI-compatible response payload is not an object');
  }
  const choices = payload['choices'];
  if (!Array.isArray(choices) || choices.length === 0) {
    throw new ModelOutputError('OpenAI-compatible response returned no choices');
  }
  const first = choices[0];
  if (!isPlainObject(first) || !isPlainObject(first['message'])) {
    throw new ModelOutputError('OpenAI-compatible choice is missing message');
  }
  const content = first['message']['content'];
  if (typeof content !== 'string' || content.trim().length === 0) {
    throw new ModelOutputError('OpenAI-compatible message content is empty');
  }
  return content;
}

function extractUsage(
  payload: unknown,
  request: ExtractionRequest,
  extraction: unknown,
): ModelUsage {
  if (isPlainObject(payload) && isPlainObject(payload['usage'])) {
    const usage = payload['usage'];
    const promptTokens = usage['prompt_tokens'];
    const completionTokens = usage['completion_tokens'];
    if (isNonNegativeInt(promptTokens) && isNonNegativeInt(completionTokens)) {
      return {
        inputTokens: promptTokens,
        outputTokens: completionTokens,
        estimated: false,
      };
    }
  }
  return {
    inputTokens: estimateTokens(request),
    outputTokens: estimateTokens(extraction),
    estimated: true,
  };
}

export class OpenAICompatibleModelAdapter implements ModelAdapter {
  readonly id = 'openai-compatible' as const;
  private readonly baseUrl: string;
  private readonly model: string;
  private readonly apiKey?: string;
  private readonly responseFormat: OpenAIResponseFormatMode;
  private readonly fetchImpl: typeof fetch;

  constructor(options: OpenAICompatibleAdapterOptions) {
    const baseUrl = options.baseUrl.trim().replace(/\/+$/, '');
    const model = options.model.trim();
    if (baseUrl.length === 0) {
      throw new RangeError('OpenAI-compatible baseUrl must be a non-empty string');
    }
    if (model.length === 0) {
      throw new RangeError('OpenAI-compatible model must be a non-empty string');
    }
    this.baseUrl = baseUrl;
    this.model = model;
    if (options.apiKey !== undefined && options.apiKey.trim().length > 0) {
      this.apiKey = options.apiKey.trim();
    }
    this.responseFormat = options.responseFormat ?? 'json_schema';
    this.fetchImpl =
      options.fetchImpl ??
      ((...args: Parameters<typeof fetch>): ReturnType<typeof fetch> =>
        globalThis.fetch(...args));
  }

  async extract(request: ExtractionRequest, signal?: AbortSignal): Promise<ExtractionResponse> {
    const url = `${this.baseUrl}/chat/completions`;
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    if (this.apiKey !== undefined) {
      headers['Authorization'] = `Bearer ${this.apiKey}`;
    }

    const responseFormatPayload =
      this.responseFormat === 'json_schema'
        ? {
            type: 'json_schema',
            json_schema: {
              name: 'erp_extraction',
              strict: true,
              schema: OPENAI_EXTRACTION_JSON_SCHEMA,
            },
          }
        : { type: 'json_object' };

    const body = {
      model: this.model,
      temperature: 0,
      messages: [
        { role: 'system', content: buildExtractionSystemPrompt(request) },
        { role: 'user', content: request.utterance },
      ],
      response_format: responseFormatPayload,
    };

    const response = await this.fetchImpl(url, {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
      ...(signal !== undefined ? { signal } : {}),
    });

    if (!response.ok) {
      throw new OpenAICompatibleAdapterError(
        `OpenAI-compatible API request failed with status ${response.status}`,
        response.status,
      );
    }

    const payload: unknown = await response.json();
    const content = extractChoiceContent(payload);

    let parsedJson: unknown;
    try {
      parsedJson = JSON.parse(content);
    } catch {
      throw new ModelOutputError('OpenAI-compatible provider returned invalid JSON content');
    }

    const extraction = normalizeWireExtraction(parsedJson);
    return {
      extraction,
      usage: extractUsage(payload, request, extraction),
    };
  }
}
