import { describe, expect, it } from 'vitest';
import { ModelOutputError, estimateTokens, parseModelExtraction } from './index.js';

describe('model extraction parsing & token estimation', () => {
  it('applies defaults for fields and mentions on valid extraction objects', () => {
    const parsed = parseModelExtraction({
      intent: 'start_action',
      actionId: 'suppliers.create',
    });

    expect(parsed).toEqual({
      intent: 'start_action',
      actionId: 'suppliers.create',
      fields: {},
      mentions: [],
    });
  });

  it('rejects malformed outputs with ModelOutputError', () => {
    expect(() => parseModelExtraction({ intent: 'invalid_intent' })).toThrow(ModelOutputError);
    expect(() =>
      parseModelExtraction({
        intent: 'start_action',
        mentions: [{ field: 'lines', text: 'termos', quantity: -2 }],
      }),
    ).toThrow(ModelOutputError);
  });

  it('estimates tokens safely for defined and undefined values', () => {
    expect(estimateTokens(undefined)).toBe(0);
    expect(estimateTokens({ hello: 'world' })).toBe(Math.ceil(JSON.stringify({ hello: 'world' }).length / 4));
  });
});
