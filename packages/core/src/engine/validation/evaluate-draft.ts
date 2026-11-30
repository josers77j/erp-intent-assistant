import { messages } from '../../i18n/es.js';
import type {
  AnyActionSchema,
  ConditionalRule,
  DraftRecord,
  FieldSpec,
  QuickValue,
} from '../../schema/types.js';

export interface FieldIssue {
  readonly field: string;
  readonly message: string;
  readonly example?: string;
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

function resolveIssueDetails(
  issue: { readonly code: string; readonly format?: string },
  field: FieldSpec<DraftRecord> | undefined,
): { readonly message: string; readonly example?: string } {
  if ((issue.code === 'invalid_format' && issue.format === 'email') || field?.type === 'email') {
    return {
      message: messages.validationInvalidEmail,
      example: field?.example ?? 'nombre@empresa.com',
    };
  }
  if (field?.type === 'enum') {
    const enumExample =
      field.example ??
      (field.enumValues !== undefined && field.enumValues.length > 0
        ? field.enumValues.map((option) => option.label).join(', ')
        : undefined);
    return {
      message: messages.validationInvalidEnum,
      ...(enumExample !== undefined ? { example: enumExample } : {}),
    };
  }
  if (field?.type === 'boolean') {
    return {
      message: messages.validationInvalidBoolean,
      example: field.example ?? 'Sí o No',
    };
  }
  if (field?.type === 'number') {
    return {
      message: messages.validationInvalidNumber,
      example: field.example ?? '10',
    };
  }
  if (field?.type === 'date') {
    return {
      message: messages.validationInvalidDate,
      example: field.example ?? '15/05/2026 o 2026-05-15',
    };
  }
  if (field?.type === 'dateRange') {
    return {
      message: messages.validationInvalidDateRange,
      example: field.example ?? 'mayo 2026 o del 01/05/2026 al 31/05/2026',
    };
  }
  if (field?.type === 'lineItems') {
    return {
      message: messages.validationInvalidLineItems,
      example: field.example ?? '2 termos y 1 filtro',
    };
  }
  if (issue.code === 'too_small') {
    return {
      message: messages.validationRequired,
      ...(field?.example !== undefined ? { example: field.example } : {}),
    };
  }
  return {
    message: messages.validationInvalidValue,
    ...(field?.example !== undefined ? { example: field.example } : {}),
  };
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

  const fieldByKey = new Map(schema.fields.map((field) => [field.key, field]));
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
      const details = resolveIssueDetails(
        format !== undefined ? { code: issue.code, format } : { code: issue.code },
        fieldByKey.get(fieldKey),
      );
      invalidFields.push({
        field: fieldKey,
        message: details.message,
        ...(details.example !== undefined ? { example: details.example } : {}),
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
