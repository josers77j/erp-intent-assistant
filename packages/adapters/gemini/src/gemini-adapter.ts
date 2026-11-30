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
import { GEMINI_EXTRACTION_SCHEMA } from './schema.js';

export const DEFAULT_GEMINI_MODEL = 'gemini-2.5-flash-lite';
export const DEFAULT_GEMINI_BASE_URL = 'https://generativelanguage.googleapis.com/v1beta';

export interface GeminiAdapterOptions {
  readonly apiKey: string;
  readonly model?: string;
  readonly baseUrl?: string;
  readonly fetchImpl?: typeof fetch;
}

export class GeminiAdapterError extends Error {
  readonly statusCode?: number;

  constructor(message: string, statusCode?: number) {
    super(message);
    this.name = 'GeminiAdapterError';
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

function extractCandidateText(payload: unknown): string {
  if (!isPlainObject(payload)) {
    throw new ModelOutputError('Gemini response payload is not an object');
  }
  const candidates = payload['candidates'];
  if (!Array.isArray(candidates) || candidates.length === 0) {
    throw new ModelOutputError('Gemini response returned no candidates');
  }
  const first = candidates[0];
  if (!isPlainObject(first) || !isPlainObject(first['content'])) {
    throw new ModelOutputError('Gemini candidate is missing content');
  }
  const parts = first['content']['parts'];
  if (!Array.isArray(parts) || parts.length === 0) {
    throw new ModelOutputError('Gemini candidate returned no parts');
  }
  const firstPart = parts[0];
  if (!isPlainObject(firstPart) || typeof firstPart['text'] !== 'string') {
    throw new ModelOutputError('Gemini part does not contain text');
  }
  return firstPart['text'];
}

function extractUsage(
  payload: unknown,
  request: ExtractionRequest,
  extraction: unknown,
): ModelUsage {
  if (isPlainObject(payload) && isPlainObject(payload['usageMetadata'])) {
    const meta = payload['usageMetadata'];
    const promptTokens = meta['promptTokenCount'];
    const outputTokens = meta['candidatesTokenCount'];
    if (isNonNegativeInt(promptTokens) && isNonNegativeInt(outputTokens)) {
      return {
        inputTokens: promptTokens,
        outputTokens,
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

export class GeminiModelAdapter implements ModelAdapter {
  readonly id = 'gemini' as const;
  private readonly apiKey: string;
  private readonly model: string;
  private readonly baseUrl: string;
  private readonly fetchImpl: typeof fetch;

  constructor(options: GeminiAdapterOptions) {
    const trimmedKey = options.apiKey.trim();
    if (trimmedKey.length === 0) {
      throw new RangeError('Gemini apiKey must be a non-empty string');
    }
    this.apiKey = trimmedKey;
    this.model = options.model ?? DEFAULT_GEMINI_MODEL;
    this.baseUrl = (options.baseUrl ?? DEFAULT_GEMINI_BASE_URL).replace(/\/+$/, '');
    this.fetchImpl = options.fetchImpl ?? globalThis.fetch;
  }

  async extract(request: ExtractionRequest, signal?: AbortSignal): Promise<ExtractionResponse> {
    const url = `${this.baseUrl}/models/${encodeURIComponent(this.model)}:generateContent`;
    const body = {
      systemInstruction: {
        parts: [{ text: buildExtractionSystemPrompt(request) }],
      },
      contents: [
        {
          role: 'user',
          parts: [{ text: request.utterance }],
        },
      ],
      generationConfig: {
        temperature: 0,
        responseMimeType: 'application/json',
        responseSchema: GEMINI_EXTRACTION_SCHEMA,
        thinkingConfig: {
          thinkingBudget: 0,
        },
      },
    };

    const response = await this.fetchImpl(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': this.apiKey,
      },
      body: JSON.stringify(body),
      ...(signal !== undefined ? { signal } : {}),
    });

    if (!response.ok) {
      throw new GeminiAdapterError(
        `Gemini API request failed with status ${response.status}`,
        response.status,
      );
    }

    const payload: unknown = await response.json();
    const rawText = extractCandidateText(payload);

    let parsedJson: unknown;
    try {
      parsedJson = JSON.parse(rawText);
    } catch {
      throw new ModelOutputError('Gemini returned invalid JSON content');
    }

    const extraction = normalizeWireExtraction(parsedJson);
    return {
      extraction,
      usage: extractUsage(payload, request, extraction),
    };
  }
}
