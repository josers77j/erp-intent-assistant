import type { ActionSchema, DraftRecord } from './types.js';

export function defineAction<TDraft extends DraftRecord>(
  schema: ActionSchema<TDraft>,
): ActionSchema<TDraft> {
  return schema;
}
