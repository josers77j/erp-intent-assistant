import type { ActionCatalogEntry } from '../schema/types.js';

export interface ActiveDraftContext {
  readonly actionId: string;
  readonly sections: readonly string[];
}

export interface ExtractionRequest {
  readonly utterance: string;
  readonly catalog: readonly ActionCatalogEntry[];
  readonly activeDraft?: ActiveDraftContext;
  readonly locale: 'es';
}

export interface ModelUsage {
  readonly inputTokens: number;
  readonly outputTokens: number;
  readonly estimated: boolean;
}

export interface ExtractionResponse {
  readonly extraction: unknown;
  readonly usage: ModelUsage;
}

export interface ModelAdapter {
  readonly id: string;
  extract(request: ExtractionRequest, signal?: AbortSignal): Promise<ExtractionResponse>;
}
