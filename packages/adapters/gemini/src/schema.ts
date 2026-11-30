export const GEMINI_EXTRACTION_SCHEMA = {
  type: 'OBJECT',
  properties: {
    intent: {
      type: 'STRING',
      enum: ['start_action', 'edit_draft', 'unknown'],
    },
    actionId: { type: 'STRING' },
    candidateActionIds: {
      type: 'ARRAY',
      items: { type: 'STRING' },
    },
    fields: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          key: { type: 'STRING' },
          value: { type: 'STRING' },
        },
        required: ['key', 'value'],
      },
    },
    mentions: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          field: { type: 'STRING' },
          text: { type: 'STRING' },
          quantity: { type: 'NUMBER' },
        },
        required: ['field', 'text'],
      },
    },
    timeExpression: { type: 'STRING' },
    targetSection: { type: 'STRING' },
  },
  required: ['intent', 'fields', 'mentions'],
} as const;
