import { z } from 'zod';

export const modelExtractionSchema = z.object({
  intent: z.enum(['start_action', 'edit_draft', 'unknown']),
  actionId: z.string().min(1).optional(),
  candidateActionIds: z.array(z.string().min(1)).optional(),
  fields: z.record(z.string(), z.unknown()).default({}),
  mentions: z
    .array(
      z.object({
        field: z.string().min(1),
        text: z.string().min(1),
        quantity: z.number().positive().optional(),
      }),
    )
    .default([]),
  timeExpression: z.string().min(1).optional(),
  targetSection: z.string().min(1).optional(),
});

export type ModelExtraction = z.infer<typeof modelExtractionSchema>;

export class ModelOutputError extends Error {
  constructor(message = 'Model output does not match extraction schema') {
    super(message);
    this.name = 'ModelOutputError';
  }
}

export function parseModelExtraction(raw: unknown): ModelExtraction {
  const parsed = modelExtractionSchema.safeParse(raw);
  if (!parsed.success) {
    throw new ModelOutputError(parsed.error.message);
  }
  return parsed.data;
}

export function estimateTokens(value: unknown): number {
  if (value === undefined) {
    return 0;
  }
  const serialized = JSON.stringify(value);
  if (serialized === undefined) {
    return 0;
  }
  return Math.ceil(serialized.length / 4);
}
