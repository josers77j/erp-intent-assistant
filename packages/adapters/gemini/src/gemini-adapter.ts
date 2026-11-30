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

export interface GeminiModelInfo {
  readonly id: string;
  readonly displayName: string;
  readonly freeTierCandidate: boolean;
}

export const GEMINI_FREE_PRESET_MODELS: readonly GeminiModelInfo[] = [
  { id: 'gemini-3.5-flash-lite', displayName: 'Gemini 3.5 Flash-Lite', freeTierCandidate: true },
  { id: 'gemini-3.1-flash-lite', displayName: 'Gemini 3.1 Flash-Lite', freeTierCandidate: true },
  { id: 'gemini-3.8-flash', displayName: 'Gemini 3.8 Flash', freeTierCandidate: true },
  { id: 'gemini-3.6-flash', displayName: 'Gemini 3.6 Flash', freeTierCandidate: true },
  { id: 'gemini-4-hydrogen', displayName: 'Gemini 4 Hydrogen', freeTierCandidate: true },
  { id: 'gemma-4', displayName: 'Gemma 4', freeTierCandidate: true },
] as const;

export interface ListGeminiModelsOptions {
  readonly apiKey: string;
  readonly baseUrl?: string;
  readonly fetchImpl?: typeof fetch;
  readonly signal?: AbortSignal;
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

function supportsThinkingBudgetZero(model: string): boolean {
  return /^gemini-2\.5-/i.test(model);
}

const EXCLUDED_MODEL_TOKENS = [
  'embedding',
  'imagen',
  'veo',
  'tts',
  'aqa',
  'robotics',
  'computer-use',
  'image',
  'audio',
  'live',
  'learnlm',
  'deep-research',
] as const;

function modelSortRank(id: string): number {
  const lower = id.toLowerCase();
  if (lower.includes('flash-lite')) {
    return 0;
  }
  if (lower.includes('flash')) {
    return 1;
  }
  if (lower.includes('hydrogen')) {
    return 2;
  }
  if (lower.startsWith('gemma-')) {
    return 3;
  }
  return 4;
}

function parseGeminiModelEntry(entry: unknown): GeminiModelInfo | null {
  if (!isPlainObject(entry) || typeof entry['name'] !== 'string') {
    return null;
  }
  const methods = entry['supportedGenerationMethods'];
  if (!Array.isArray(methods) || !methods.includes('generateContent')) {
    return null;
  }
  const id = entry['name'].replace(/^models\//, '').trim();
  const lower = id.toLowerCase();
  if (!(lower.startsWith('gemini-') || lower.startsWith('gemma-'))) {
    return null;
  }
  if (EXCLUDED_MODEL_TOKENS.some((token) => lower.includes(token))) {
    return null;
  }
  const rawDisplay = entry['displayName'];
  const displayName =
    typeof rawDisplay === 'string' && rawDisplay.trim().length > 0 ? rawDisplay.trim() : id;
  const freeTierCandidate =
    (lower.includes('flash') && !lower.includes('pro')) ||
    lower.includes('hydrogen') ||
    lower.startsWith('gemma-');
  return { id, displayName, freeTierCandidate };
}

export async function listGeminiModels(
  options: ListGeminiModelsOptions,
): Promise<readonly GeminiModelInfo[]> {
  const trimmedKey = options.apiKey.trim();
  if (trimmedKey.length === 0) {
    throw new RangeError('Gemini apiKey must be a non-empty string');
  }
  const baseUrl = (options.baseUrl ?? DEFAULT_GEMINI_BASE_URL).replace(/\/+$/, '');
  const fetchImpl =
    options.fetchImpl ??
    ((...args: Parameters<typeof fetch>): ReturnType<typeof fetch> => globalThis.fetch(...args));
  const url = `${baseUrl}/models?pageSize=100`;

  const response = await fetchImpl(url, {
    method: 'GET',
    headers: {
      'x-goog-api-key': trimmedKey,
    },
    ...(options.signal !== undefined ? { signal: options.signal } : {}),
  });

  if (!response.ok) {
    throw new GeminiAdapterError(
      `Gemini API model list request failed with status ${response.status}`,
      response.status,
    );
  }

  const payload: unknown = await response.json();
  if (!isPlainObject(payload) || !Array.isArray(payload['models'])) {
    throw new ModelOutputError('Gemini models response payload is invalid');
  }

  const seen = new Set<string>();
  const collected: GeminiModelInfo[] = [];
  for (const entry of payload['models']) {
    const parsed = parseGeminiModelEntry(entry);
    if (parsed !== null && !seen.has(parsed.id)) {
      seen.add(parsed.id);
      collected.push(parsed);
    }
  }

  collected.sort((a, b) => {
    const rankDiff = modelSortRank(a.id) - modelSortRank(b.id);
    return rankDiff !== 0
      ? rankDiff
      : b.id.localeCompare(a.id, undefined, { numeric: true });
  });

  return collected;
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
    this.fetchImpl =
      options.fetchImpl ??
      ((...args: Parameters<typeof fetch>): ReturnType<typeof fetch> =>
        globalThis.fetch(...args));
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
        ...(supportsThinkingBudgetZero(this.model)
          ? { thinkingConfig: { thinkingBudget: 0 } }
          : {}),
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
