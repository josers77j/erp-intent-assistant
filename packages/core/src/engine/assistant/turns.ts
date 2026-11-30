import { assertActionAccess } from '../../access/access-policy.js';
import { ForbiddenError } from '../../access/forbidden-error.js';
import { formatMessage, messages } from '../../i18n/es.js';
import type { AnyActionSchema, QuickOption } from '../../schema/types.js';
import { buildDraftView } from '../drafts/drafts.js';
import { evaluateDraft } from '../validation/evaluate-draft.js';
import { createEmptySession } from './session.js';
import type { ActionHandler, EngineContext, EngineResult, SessionState } from './types.js';

function formatInvalidIssue(label: string, message: string, example?: string): string {
  return example !== undefined
    ? `${label} (${message} Ejemplo válido: ${example})`
    : `${label} (${message})`;
}

function prefixNotes(message: string, notes: readonly string[]): string {
  if (notes.length === 0) {
    return message;
  }
  return `${notes.join(' ')} ${message}`;
}

export async function advanceSession(
  session: SessionState,
  schema: AnyActionSchema,
  ctx: EngineContext,
  handler: ActionHandler,
): Promise<EngineResult> {
  if (session.draft === null) {
    return {
      turn: { status: 'not_understood', message: messages.noActiveDraft },
      session,
    };
  }

  const draft = session.draft;

  if (session.entityQueue.length > 0 && session.entityQueue[0] !== undefined) {
    const first = session.entityQueue[0];
    const options: QuickOption[] = first.candidates.map((candidate) => ({
      value: candidate.record.id,
      label:
        candidate.record.code !== undefined
          ? `${candidate.record.label} — ${candidate.record.code}`
          : candidate.record.label,
    }));
    const msg = prefixNotes(
      formatMessage(messages.ambiguousEntity, {
        count: first.candidates.length,
        text: first.text,
      }),
      session.notes,
    );
    return {
      turn: {
        status: 'ambiguous',
        message: msg,
        options,
        draft: buildDraftView(schema, draft),
      },
      session: {
        ...session,
        pending: { kind: 'entity' },
        notes: [],
      },
    };
  }

  const evaluation = evaluateDraft(schema, draft.values);
  if (evaluation.pendingRule !== null) {
    const msg = prefixNotes(evaluation.pendingRule.question, session.notes);
    return {
      turn: {
        status: 'needs_choice',
        message: msg,
        options: evaluation.pendingRule.options,
        draft: buildDraftView(schema, draft),
      },
      session: {
        ...session,
        pending: { kind: 'rule', ruleId: evaluation.pendingRule.id },
        notes: [],
      },
    };
  }

  const labelByKey = new Map(schema.fields.map((field) => [field.key, field.label]));

  if (evaluation.missingFields.length > 0 || evaluation.invalidFields.length > 0) {
    const parts: string[] = [];
    if (evaluation.invalidFields.length > 0) {
      const invalidLabels = evaluation.invalidFields.map((issue) =>
        formatInvalidIssue(labelByKey.get(issue.field) ?? issue.field, issue.message, issue.example),
      );
      parts.push(formatMessage(messages.invalidFields, { fields: invalidLabels.join('; ') }));
    }
    if (evaluation.missingFields.length > 0) {
      const missingLabels = evaluation.missingFields.map((key) => labelByKey.get(key) ?? key);
      parts.push(formatMessage(messages.missingFields, { fields: missingLabels.join(', ') }));
    }
    const msg = prefixNotes(parts.join(' '), session.notes);
    return {
      turn: {
        status: 'missing_fields',
        message: msg,
        missingFields: evaluation.missingFields,
        draft: buildDraftView(schema, draft),
      },
      session: {
        ...session,
        pending: null,
        notes: [],
      },
    };
  }

  if (schema.kind === 'query') {
    try {
      assertActionAccess(ctx.tenant, ctx.user, schema.requiredPermission);
      const data = await handler.run(schema.id, draft.values, ctx);
      const msg = prefixNotes(messages.queryResult, session.notes);
      return {
        turn: {
          status: 'query_result',
          message: msg,
          actionId: schema.id,
          data,
          assumptions: session.assumptions,
        },
        session: createEmptySession(),
      };
    } catch (error) {
      if (error instanceof ForbiddenError) {
        return {
          turn: { status: 'forbidden', message: error.message, httpStatus: 403 },
          session: { ...session, notes: [] },
        };
      }
      throw error;
    }
  }

  const msg = prefixNotes(messages.readyToConfirm, session.notes);
  return {
    turn: {
      status: 'ready_to_confirm',
      message: msg,
      draft: buildDraftView(schema, draft),
    },
    session: {
      ...session,
      pending: null,
      notes: [],
    },
  };
}
