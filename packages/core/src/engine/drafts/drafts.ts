import { DateTime } from 'luxon';
import type {
  AnyActionSchema,
  DraftRecord,
  EnumOption,
  FieldSpec,
  FieldType,
  QuickValue,
} from '../../schema/types.js';
import { normalizeText } from '../shared/text.js';
import { evaluateDraft, type DraftEvaluation } from '../validation/evaluate-draft.js';

export interface DraftState {
  readonly actionId: string;
  readonly values: Readonly<Record<string, unknown>>;
  readonly ruleAnswers: Readonly<Record<string, QuickValue>>;
}

export interface PatchResult {
  readonly draft: DraftState;
  readonly applied: readonly string[];
  readonly ignored: readonly string[];
}

export interface DraftFieldView {
  readonly key: string;
  readonly label: string;
  readonly type: FieldType;
  readonly value: unknown;
  readonly required: boolean;
  readonly missing: boolean;
  readonly issue: string | null;
  readonly example?: string;
  readonly enumValues?: readonly EnumOption[];
}

export interface DraftSectionView {
  readonly id: string;
  readonly label: string;
  readonly fields: readonly DraftFieldView[];
  readonly complete: boolean;
}

export interface DraftView {
  readonly actionId: string;
  readonly sections: readonly DraftSectionView[];
  readonly evaluation: DraftEvaluation;
}

export class UnknownRuleError extends Error {
  readonly ruleId: string;

  constructor(ruleId: string) {
    super(`Unknown conditional rule "${ruleId}"`);
    this.name = 'UnknownRuleError';
    this.ruleId = ruleId;
  }
}

const NUMBER_PATTERN = /^-?\d+([.,]\d+)?$/;
const ISO_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const DMY_SLASH_PATTERN = /^\d{1,2}\/\d{1,2}\/\d{4}$/;

export function coerceFieldValue(field: FieldSpec<DraftRecord>, raw: unknown): unknown {
  switch (field.type) {
    case 'string': {
      if (typeof raw === 'string') {
        return raw.trim();
      }
      if (typeof raw === 'number' && Number.isFinite(raw)) {
        return String(raw);
      }
      return raw;
    }
    case 'email': {
      if (typeof raw === 'string') {
        return raw.trim().toLowerCase();
      }
      return raw;
    }
    case 'number': {
      if (typeof raw === 'number' && Number.isFinite(raw)) {
        return raw;
      }
      if (typeof raw === 'string') {
        const trimmed = raw.trim();
        if (NUMBER_PATTERN.test(trimmed)) {
          return Number(trimmed.replace(',', '.'));
        }
      }
      return raw;
    }
    case 'boolean': {
      if (typeof raw === 'boolean') {
        return raw;
      }
      if (typeof raw === 'string') {
        const norm = normalizeText(raw);
        if (norm === 'si' || norm === 'true') {
          return true;
        }
        if (norm === 'no' || norm === 'false') {
          return false;
        }
      }
      return raw;
    }
    case 'enum': {
      if (typeof raw === 'string' && field.enumValues !== undefined) {
        const norm = normalizeText(raw);
        const match = field.enumValues.find(
          (option) =>
            normalizeText(option.value) === norm || normalizeText(option.label) === norm,
        );
        if (match !== undefined) {
          return match.value;
        }
      }
      return raw;
    }
    case 'date': {
      if (typeof raw === 'string') {
        const trimmed = raw.trim();
        if (ISO_DATE_PATTERN.test(trimmed)) {
          const dt = DateTime.fromISO(trimmed, { zone: 'utc' });
          if (dt.isValid) {
            return trimmed;
          }
        }
        if (DMY_SLASH_PATTERN.test(trimmed)) {
          const dt = DateTime.fromFormat(trimmed, 'd/M/yyyy', { zone: 'utc' });
          const iso = dt.isValid ? dt.toISODate() : null;
          if (iso !== null) {
            return iso;
          }
        }
      }
      return raw;
    }
    case 'dateRange':
    case 'entityRef':
    case 'lineItems':
      return raw;
  }
}

export function createDraft(
  schema: AnyActionSchema,
  initial?: Readonly<Record<string, unknown>>,
): PatchResult {
  const empty: DraftState = {
    actionId: schema.id,
    values: {},
    ruleAnswers: {},
  };
  if (initial === undefined) {
    return { draft: empty, applied: [], ignored: [] };
  }
  return applyPatch(schema, empty, initial);
}

export function applyPatch(
  schema: AnyActionSchema,
  draft: DraftState,
  patch: Readonly<Record<string, unknown>>,
  options?: { readonly section?: string },
): PatchResult {
  const fieldByKey = new Map<string, FieldSpec<DraftRecord>>();
  for (const field of schema.fields) {
    fieldByKey.set(field.key, field);
  }

  const nextValues: Record<string, unknown> = { ...draft.values };
  const nextRuleAnswers: Record<string, QuickValue> = { ...draft.ruleAnswers };
  const applied: string[] = [];
  const ignored: string[] = [];

  for (const [key, rawValue] of Object.entries(patch)) {
    const field = fieldByKey.get(key);
    if (field === undefined) {
      ignored.push(key);
      continue;
    }
    if (options?.section !== undefined && field.section !== options.section) {
      ignored.push(key);
      continue;
    }
    if (rawValue === undefined || rawValue === null) {
      ignored.push(key);
      continue;
    }

    const coerced = coerceFieldValue(field, rawValue);
    nextValues[key] = coerced;
    applied.push(key);

    if (schema.conditionalRules !== undefined) {
      for (const rule of schema.conditionalRules) {
        if (rule.field === key) {
          const matchedOption = rule.options.find((option) => option.value === coerced);
          if (matchedOption !== undefined) {
            nextRuleAnswers[rule.id] = matchedOption.value;
          }
        }
      }
    }
  }

  return {
    draft: {
      actionId: draft.actionId,
      values: nextValues,
      ruleAnswers: nextRuleAnswers,
    },
    applied,
    ignored,
  };
}

export function clearFields(
  schema: AnyActionSchema,
  draft: DraftState,
  keys: readonly string[],
): DraftState {
  const keysToClear = new Set(keys);
  const nextValues: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(draft.values)) {
    if (!keysToClear.has(key)) {
      nextValues[key] = value;
    }
  }

  const nextRuleAnswers: Record<string, QuickValue> = {};
  const clearedRuleIds = new Set(
    (schema.conditionalRules ?? [])
      .filter((rule) => keysToClear.has(rule.field))
      .map((rule) => rule.id),
  );
  for (const [ruleId, answer] of Object.entries(draft.ruleAnswers)) {
    if (!clearedRuleIds.has(ruleId)) {
      nextRuleAnswers[ruleId] = answer;
    }
  }

  return {
    actionId: draft.actionId,
    values: nextValues,
    ruleAnswers: nextRuleAnswers,
  };
}

export function answerRule(
  schema: AnyActionSchema,
  draft: DraftState,
  ruleId: string,
  answer: QuickValue,
): DraftState {
  const rule = schema.conditionalRules?.find((item) => item.id === ruleId);
  if (rule === undefined) {
    throw new UnknownRuleError(ruleId);
  }
  const validOption = rule.options.some((option) => option.value === answer);
  if (!validOption) {
    throw new RangeError(`Invalid answer for conditional rule "${ruleId}"`);
  }

  return {
    actionId: draft.actionId,
    values: {
      ...draft.values,
      [rule.field]: answer,
    },
    ruleAnswers: {
      ...draft.ruleAnswers,
      [rule.id]: answer,
    },
  };
}

export function buildDraftView(schema: AnyActionSchema, draft: DraftState): DraftView {
  const evaluation = evaluateDraft(schema, draft.values);
  const requiredSet = new Set(evaluation.requiredFields);
  const missingSet = new Set(evaluation.missingFields);
  if (evaluation.pendingRule !== null) {
    missingSet.add(evaluation.pendingRule.field);
  }

  const issueByField = new Map<string, string>();
  for (const issue of evaluation.invalidFields) {
    issueByField.set(issue.field, issue.message);
  }

  const sections: DraftSectionView[] = schema.sections.map((section) => {
    const fields: DraftFieldView[] = schema.fields
      .filter((field) => field.section === section.id)
      .map((field) => ({
        key: field.key,
        label: field.label,
        type: field.type,
        value: draft.values[field.key],
        required: requiredSet.has(field.key),
        missing: missingSet.has(field.key),
        issue: issueByField.get(field.key) ?? null,
        ...(field.example !== undefined ? { example: field.example } : {}),
        ...(field.enumValues !== undefined ? { enumValues: field.enumValues } : {}),
      }));

    const complete = fields.every((field) => !field.missing && field.issue === null);
    return {
      id: section.id,
      label: section.label,
      fields,
      complete,
    };
  });

  return {
    actionId: draft.actionId,
    sections,
    evaluation,
  };
}

export function formatDraftFieldValue(field: DraftFieldView): string {
  if (field.value === undefined || field.value === null || field.value === '') {
    return '—';
  }
  if (typeof field.value === 'boolean') {
    return field.value ? 'Sí' : 'No';
  }
  if (Array.isArray(field.value)) {
    return `${field.value.length} línea(s)`;
  }
  if (field.type === 'enum' && field.enumValues !== undefined) {
    const match = field.enumValues.find((option) => option.value === String(field.value));
    if (match !== undefined) {
      return match.label;
    }
  }
  return String(field.value);
}
