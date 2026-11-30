export const OPENAI_EXTRACTION_JSON_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  properties: {
    intent: {
      type: 'string',
      enum: ['start_action', 'edit_draft', 'unknown'],
    },
    actionId: { type: ['string', 'null'] },
    candidateActionIds: {
      type: ['array', 'null'],
      items: { type: 'string' },
    },
    fields: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        properties: {
          key: { type: 'string' },
          value: { type: 'string' },
        },
        required: ['key', 'value'],
      },
    },
    mentions: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        properties: {
          field: { type: 'string' },
          text: { type: 'string' },
          quantity: { type: ['number', 'null'] },
        },
        required: ['field', 'text', 'quantity'],
      },
    },
    timeExpression: { type: ['string', 'null'] },
    targetSection: { type: ['string', 'null'] },
  },
  required: [
    'intent',
    'actionId',
    'candidateActionIds',
    'fields',
    'mentions',
    'timeExpression',
    'targetSection',
  ],
} as const;
