import type { SessionState } from './types.js';

export function createEmptySession(): SessionState {
  return {
    draft: null,
    pending: null,
    entityQueue: [],
    assumptions: [],
    notes: [],
  };
}
