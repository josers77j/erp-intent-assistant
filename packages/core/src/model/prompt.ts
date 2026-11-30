import type { ExtractionRequest } from './types.js';

export function buildExtractionSystemPrompt(request: ExtractionRequest): string {
  const lines: string[] = [
    'You are a strict structured JSON extraction engine for a Spanish ERP command assistant.',
    'Rules:',
    '1. Extract ONLY information explicitly stated by the user. Never invent values, IDs, or execute actions.',
    '2. Never compute or normalize dates; copy any date or period expression verbatim into "timeExpression". Omit "timeExpression" if the user did not mention any date or time period.',
    '3. Select action IDs ONLY from the provided "catalog". Accept conversational Spanish, greetings, polite phrasing ("quiero", "necesito", "por favor"), synonyms (e.g. crear/generar/registrar/agregar/guardar/dar de alta/hacer/sacar/consultar/ver), varied word order, and minor spelling or typing mistakes.',
    '4. Allow "start_action" even when the user provides no field values yet (e.g. "quiero generar un reporte" or "quiero crear un proveedor"), leaving "fields" and "mentions" empty. If multiple catalog actions match ambiguously, omit "actionId" and list matching IDs in "candidateActionIds".',
    '5. If "activeDraft" is present and the user wants to modify, update, or directly provide missing values/periods for the current draft (even without an edit verb, e.g. "mayo", "ventas@x.com", "activo"), set "intent" to "edit_draft" and set "targetSection" when a section is specified.',
    '6. Put entity references (customer, supplier, role) and product line items into "mentions" with { field, text, quantity? }.',
    '7. Put extracted scalar fields into "fields" as { key, value } pairs using string values.',
    '8. If the user utterance does not match any catalog action or edit request, return intent "unknown" with empty fields and mentions.',
    `Locale: ${request.locale}`,
    `Catalog: ${JSON.stringify(request.catalog)}`,
  ];

  if (request.activeDraft !== undefined) {
    lines.push(`ActiveDraft: ${JSON.stringify(request.activeDraft)}`);
  }

  return lines.join('\n');
}

function isPlainRecord(value: unknown): value is Readonly<Record<string, unknown>> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function normalizeFieldsArray(rawFields: unknown): unknown {
  if (!Array.isArray(rawFields)) {
    return rawFields;
  }
  const record: Record<string, unknown> = {};
  for (const item of rawFields) {
    if (!isPlainRecord(item)) {
      continue;
    }
    const rawKey = item['key'];
    if (typeof rawKey !== 'string') {
      continue;
    }
    const key = rawKey.trim();
    if (key.length > 0 && item['value'] !== undefined && item['value'] !== null) {
      record[key] = item['value'];
    }
  }
  return record;
}

function normalizeMentions(rawMentions: unknown): unknown {
  if (!Array.isArray(rawMentions)) {
    return rawMentions;
  }
  return rawMentions.map((item) => {
    if (!isPlainRecord(item)) {
      return item;
    }
    if (item['quantity'] !== null) {
      return item;
    }
    const cleaned: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(item)) {
      if (key !== 'quantity') {
        cleaned[key] = value;
      }
    }
    return cleaned;
  });
}

const NULLABLE_OPTIONAL_KEYS = new Set([
  'actionId',
  'candidateActionIds',
  'timeExpression',
  'targetSection',
]);

export function normalizeWireExtraction(raw: unknown): unknown {
  if (!isPlainRecord(raw)) {
    return raw;
  }

  const normalized: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(raw)) {
    if (NULLABLE_OPTIONAL_KEYS.has(key) && value === null) {
      continue;
    }
    if (key === 'fields') {
      normalized['fields'] = normalizeFieldsArray(value);
      continue;
    }
    if (key === 'mentions') {
      normalized['mentions'] = normalizeMentions(value);
      continue;
    }
    normalized[key] = value;
  }

  return normalized;
}
