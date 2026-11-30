import { messages } from '../../i18n/es.js';
import type {
  AnyActionSchema,
  ConditionalRule,
  DraftRecord,
  QuickValue,
} from '../../schema/types.js';

export interface FieldIssue {
  readonly field: string;
  readonly message: string;
}

export interface DraftEvaluation {
  readonly pendingRule: ConditionalRule<DraftRecord> | null;
  readonly requiredFields: readonly string[];
  readonly missingFields: readonly string[];
  readonly invalidFields: readonly FieldIssue[];
  readonly isComplete: boolean;
}

export function isMissingValue(value: unknown): boolean {
  if (value === undefined || value === null) {
    return true;
  }
  if (typeof value === 'string') {
    return value.trim().length === 0;
  }
  if (Array.isArray(value)) {
    return value.length === 0;
  }
  return false;
}

function isQuickValue(value: unknown): value is QuickValue {
  return typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean';
}

function mapIssueMessage(issue: { readonly code: string; readonly format?: string }): string {
  if (issue.code === 'invalid_format' && issue.format === 'email') {
    return messages.validationInvalidEmail;
  }
  if (issue.code === 'too_small') {
    return messages.validationRequired;
  }
  return messages.validationInvalidValue;
}

export function evaluateDraft(
  schema: AnyActionSchema,
  values: Readonly<Record<string, unknown>>,
): DraftEvaluation {
  const pendingRule = schema.conditionalRules?.find((rule) => rule.isPending(values)) ?? null;

  const requiredSet = new Set<string>();
  for (const field of schema.fields) {
    if (field.required || field.requiredWhen?.(values) === true) {
      requiredSet.add(field.key);
    }
  }

  if (schema.conditionalRules !== undefined) {
    for (const rule of schema.conditionalRules) {
      if (!rule.isPending(values)) {
        const answer = values[rule.field];
        if (isQuickValue(answer)) {
          for (const requiredKey of rule.requiredFieldsFor(answer)) {
            requiredSet.add(requiredKey);
          }
        }
      }
    }
  }

  const requiredFields = schema.fields
    .map((field) => field.key)
    .filter((key) => requiredSet.has(key));

  const missingFields = requiredFields.filter(
    (key) => key !== pendingRule?.field && isMissingValue(values[key]),
  );

  const parsed = schema.draftSchema.safeParse(values);
  const invalidFields: FieldIssue[] = [];
  const seenInvalid = new Set<string>();

  if (!parsed.success) {
    for (const issue of parsed.error.issues) {
      const fieldKey = issue.path[0];
      if (typeof fieldKey !== 'string') {
        continue;
      }
      if (isMissingValue(values[fieldKey]) || seenInvalid.has(fieldKey)) {
        continue;
      }
      seenInvalid.add(fieldKey);
      const format = 'format' in issue && typeof issue.format === 'string' ? issue.format : undefined;
      invalidFields.push({
        field: fieldKey,
        message: mapIssueMessage(
          format !== undefined ? { code: issue.code, format } : { code: issue.code },
        ),
      });
    }
  }

  const isComplete =
    pendingRule === null && missingFields.length === 0 && parsed.success;

  return {
    pendingRule,
    requiredFields,
    missingFields,
    invalidFields,
    isComplete,
  };
}
