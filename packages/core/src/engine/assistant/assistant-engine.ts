import {
  assertActionAccess,
  checkActionAccess,
  checkAssistantAccess,
} from '../../access/access-policy.js';
import { ForbiddenError } from '../../access/forbidden-error.js';
import { formatMessage, messages } from '../../i18n/es.js';
import {
  ModelOutputError,
  parseModelExtraction,
  type ActiveDraftContext,
  type ModelExtraction,
} from '../../model/index.js';
import type { QuickValue } from '../../schema/types.js';
import {
  UnknownRuleError,
  answerRule,
  applyPatch,
  createDraft,
} from '../drafts/drafts.js';
import { evaluateDraft } from '../validation/evaluate-draft.js';
import { answerCapabilityQuery } from './capability-queries.js';
import {
  classifyUnknownUtterance,
  formatRestrictedActionMessage,
} from './fallback-classifier.js';
import {
  FAQ_ACTION_PREFIX,
  buildUnresolvedDoubtTurn,
  faqsToCatalogEntries,
  filterAllowedFaqs,
  handleDeterministicFaq,
  looksLikeDoubtOrQuestion,
  resolveFaqByCatalogId,
} from './faq.js';
import { appendLineItem, applyMentionsAndDates } from './mentions.js';
import { createEmptySession } from './session.js';
import { advanceSession } from './turns.js';
import type {
  AssistantEngineDeps,
  EngineContext,
  EngineResult,
  SessionState,
  UserInput,
} from './types.js';

export class AssistantEngine {
  private readonly deps: AssistantEngineDeps;

  constructor(deps: AssistantEngineDeps) {
    this.deps = deps;
  }

  async handle(
    input: UserInput,
    session: SessionState,
    ctx: EngineContext,
  ): Promise<EngineResult> {
    try {
      switch (input.type) {
        case 'text':
          return await this.handleText(input.text, session, ctx);
        case 'choice':
          return await this.handleChoice(input.value, session, ctx);
        case 'edit':
          return await this.handleEdit(input.patch, input.section, session, ctx);
        case 'confirm':
          return await this.handleConfirm(session, ctx);
        case 'discard':
          return {
            turn: { status: 'discarded', message: messages.discarded },
            session: createEmptySession(),
          };
      }
    } catch (error) {
      if (error instanceof ForbiddenError) {
        return {
          turn: { status: 'forbidden', message: error.message, httpStatus: 403 },
          session,
        };
      }
      throw error;
    }
  }

  private async handleText(
    utterance: string,
    session: SessionState,
    ctx: EngineContext,
  ): Promise<EngineResult> {
    const access = checkAssistantAccess(ctx.tenant, ctx.user);
    if (!access.allowed) {
      return {
        turn: { status: 'forbidden', message: access.message, httpStatus: 403 },
        session,
      };
    }

    const allowedSchemas = this.deps.registry.listAllowed(ctx.tenant, ctx.user);
    const catalog = this.deps.registry.toCatalog(allowedSchemas);
    if (catalog.length === 0) {
      return {
        turn: {
          status: 'forbidden',
          message: messages.accessPermissionMissing,
          httpStatus: 403,
        },
        session,
      };
    }

    const allowedFaqs = filterAllowedFaqs(this.deps.faqs ?? [], ctx.tenant, ctx.user);
    const deterministicFaq = handleDeterministicFaq(utterance, session, allowedFaqs);
    if (deterministicFaq !== null) {
      return deterministicFaq;
    }

    const capabilityTurn = answerCapabilityQuery(
      utterance,
      this.deps.registry.list(),
      allowedSchemas,
    );
    if (capabilityTurn !== null) {
      return { turn: capabilityTurn, session };
    }

    if (ctx.tenant.quota !== undefined) {
      const quota = this.deps.meter.quotaStatus(ctx.tenant.tenantId, ctx.tenant.quota);
      if (quota.exceeded) {
        const message =
          quota.billingMode === 'FREE_TIER'
            ? formatMessage(messages.quotaExceededFree, {
                used: quota.usedCredits,
                limit: quota.includedCredits,
              })
            : formatMessage(messages.quotaExceededPayg, {
                used: quota.usedCredits,
                limit: quota.maxCredits ?? quota.includedCredits,
              });
        return {
          turn: { status: 'quota_exceeded', message, httpStatus: 429, quota },
          session,
        };
      }
    }

    const isDoubt = allowedFaqs.length > 0 && looksLikeDoubtOrQuestion(utterance);
    const effectiveCatalog = isDoubt ? [...catalog, ...faqsToCatalogEntries(allowedFaqs)] : catalog;

    const activeDraft = this.buildActiveDraftContext(session);
    const request =
      activeDraft !== undefined
        ? { utterance, catalog: effectiveCatalog, activeDraft, locale: 'es' as const }
        : { utterance, catalog: effectiveCatalog, locale: 'es' as const };

    let response;
    try {
      response = await this.deps.adapter.extract(request);
    } catch {
      return {
        turn: { status: 'not_understood', message: messages.assistantUnavailable },
        session,
      };
    }

    let extraction: ModelExtraction;
    try {
      extraction = parseModelExtraction(response.extraction);
    } catch (error) {
      if (error instanceof ModelOutputError) {
        this.deps.meter.record({
          tenantId: ctx.tenant.tenantId,
          actionId: null,
          inputTokens: response.usage.inputTokens,
          outputTokens: response.usage.outputTokens,
        });
        return {
          turn: { status: 'not_understood', message: messages.notUnderstood },
          session,
        };
      }
      throw error;
    }

    const trackedActionId =
      extraction.actionId !== undefined && this.deps.registry.get(extraction.actionId) !== undefined
        ? extraction.actionId
        : null;

    this.deps.meter.record({
      tenantId: ctx.tenant.tenantId,
      actionId: trackedActionId,
      inputTokens: response.usage.inputTokens,
      outputTokens: response.usage.outputTokens,
    });

    if (extraction.intent === 'unknown') {
      if (isDoubt) {
        return {
          turn: buildUnresolvedDoubtTurn(utterance, allowedFaqs),
          session,
        };
      }
      return {
        turn: classifyUnknownUtterance(utterance, this.deps.registry.list(), allowedSchemas),
        session,
      };
    }

    if (extraction.intent === 'edit_draft') {
      return this.applyEditExtraction(extraction, session, ctx);
    }

    if (
      extraction.actionId !== undefined &&
      extraction.actionId.startsWith(FAQ_ACTION_PREFIX)
    ) {
      const faqTurn = resolveFaqByCatalogId(extraction.actionId, allowedFaqs);
      if (faqTurn !== null) {
        return { turn: faqTurn, session };
      }
    }

    if (
      extraction.actionId === undefined &&
      extraction.candidateActionIds !== undefined &&
      extraction.candidateActionIds.some((id) => id.startsWith(FAQ_ACTION_PREFIX))
    ) {
      const faqSuggestions = extraction.candidateActionIds
        .filter((id) => id.startsWith(FAQ_ACTION_PREFIX))
        .map((id) => allowedFaqs.find((faq) => `${FAQ_ACTION_PREFIX}${faq.id}` === id))
        .filter((faq): faq is NonNullable<typeof faq> => faq !== undefined)
        .map((faq) => ({ value: faq.question, label: faq.question }));
      if (faqSuggestions.length > 0) {
        return {
          turn: {
            status: 'info',
            message: '¿Te referías a alguna de estas dudas?',
            suggestions: faqSuggestions,
          },
          session,
        };
      }
    }

    return this.startFromExtraction(extraction, session, ctx);
  }

  private buildActiveDraftContext(session: SessionState): ActiveDraftContext | undefined {
    if (session.draft === null) {
      return undefined;
    }
    const schema = this.deps.registry.get(session.draft.actionId);
    if (schema === undefined) {
      return undefined;
    }
    return {
      actionId: schema.id,
      sections: schema.sections.map((section) => section.id),
    };
  }

  private async startFromExtraction(
    extraction: ModelExtraction,
    session: SessionState,
    ctx: EngineContext,
  ): Promise<EngineResult> {
    let targetActionId = extraction.actionId;

    if (
      targetActionId === undefined &&
      extraction.candidateActionIds !== undefined &&
      extraction.candidateActionIds.length > 0
    ) {
      const allowedIds = new Set(
        this.deps.registry.listAllowed(ctx.tenant, ctx.user).map((schema) => schema.id),
      );
      const allowedCandidates = extraction.candidateActionIds.filter((id) => allowedIds.has(id));

      if (allowedCandidates.length > 1) {
        const options = allowedCandidates.map((id) => ({
          value: id,
          label: this.deps.registry.require(id).description,
        }));
        return {
          turn: {
            status: 'needs_choice',
            message: messages.chooseAction,
            options,
            draft: null,
          },
          session: {
            ...createEmptySession(),
            pending: {
              kind: 'action',
              candidateActionIds: allowedCandidates,
              extraction,
            },
          },
        };
      }

      if (allowedCandidates.length === 1 && allowedCandidates[0] !== undefined) {
        targetActionId = allowedCandidates[0];
      } else if (allowedCandidates.length === 0) {
        for (const candidateId of extraction.candidateActionIds) {
          const restrictedCandidate = this.deps.registry.get(candidateId);
          if (restrictedCandidate !== undefined) {
            return {
              turn: {
                status: 'forbidden',
                message: formatRestrictedActionMessage(restrictedCandidate),
                httpStatus: 403,
              },
              session,
            };
          }
        }
      }
    }

    if (targetActionId === undefined) {
      return {
        turn: { status: 'not_understood', message: messages.notUnderstood },
        session,
      };
    }

    const schema = this.deps.registry.get(targetActionId);
    if (schema === undefined) {
      return {
        turn: { status: 'not_understood', message: messages.notUnderstood },
        session,
      };
    }

    const access = checkActionAccess(ctx.tenant, ctx.user, schema.requiredPermission);
    if (!access.allowed) {
      return {
        turn: {
          status: 'forbidden',
          message: formatRestrictedActionMessage(schema),
          httpStatus: 403,
        },
        session,
      };
    }

    const created = createDraft(schema, extraction.fields);
    const freshSession: SessionState = {
      draft: created.draft,
      pending: null,
      entityQueue: [],
      assumptions: [],
      notes: [],
    };
    const updatedSession = applyMentionsAndDates(
      schema,
      created.draft,
      freshSession,
      extraction,
      this.deps.entities,
      ctx,
    );
    return advanceSession(updatedSession, schema, ctx, this.deps.handler);
  }

  private async applyEditExtraction(
    extraction: ModelExtraction,
    session: SessionState,
    ctx: EngineContext,
  ): Promise<EngineResult> {
    if (session.draft === null) {
      return {
        turn: { status: 'not_understood', message: messages.noActiveDraft },
        session,
      };
    }

    const schema = this.deps.registry.require(session.draft.actionId);
    const validSection =
      extraction.targetSection !== undefined &&
      schema.sections.some((section) => section.id === extraction.targetSection)
        ? extraction.targetSection
        : undefined;

    const patched = applyPatch(
      schema,
      session.draft,
      extraction.fields,
      validSection !== undefined ? { section: validSection } : undefined,
    );

    const updatedSession = applyMentionsAndDates(
      schema,
      patched.draft,
      session,
      extraction,
      this.deps.entities,
      ctx,
    );
    return advanceSession(updatedSession, schema, ctx, this.deps.handler);
  }

  private async handleChoice(
    value: QuickValue,
    session: SessionState,
    ctx: EngineContext,
  ): Promise<EngineResult> {
    const pending = session.pending;
    if (pending === null) {
      return {
        turn: { status: 'not_understood', message: messages.invalidChoice },
        session,
      };
    }

    if (pending.kind === 'action') {
      if (typeof value !== 'string' || !pending.candidateActionIds.includes(value)) {
        return {
          turn: { status: 'not_understood', message: messages.invalidChoice },
          session,
        };
      }
      const nextExtraction: ModelExtraction = {
        intent: pending.extraction.intent,
        actionId: value,
        fields: pending.extraction.fields,
        mentions: pending.extraction.mentions,
        ...(pending.extraction.timeExpression !== undefined
          ? { timeExpression: pending.extraction.timeExpression }
          : {}),
        ...(pending.extraction.targetSection !== undefined
          ? { targetSection: pending.extraction.targetSection }
          : {}),
      };
      return this.startFromExtraction(nextExtraction, session, ctx);
    }

    if (session.draft === null) {
      return {
        turn: { status: 'not_understood', message: messages.invalidChoice },
        session,
      };
    }

    const schema = this.deps.registry.require(session.draft.actionId);

    if (pending.kind === 'rule') {
      try {
        const nextDraft = answerRule(schema, session.draft, pending.ruleId, value);
        return advanceSession(
          { ...session, draft: nextDraft, pending: null },
          schema,
          ctx,
          this.deps.handler,
        );
      } catch (error) {
        if (error instanceof RangeError || error instanceof UnknownRuleError) {
          return {
            turn: { status: 'not_understood', message: messages.invalidChoice },
            session,
          };
        }
        throw error;
      }
    }

    const firstEntity = session.entityQueue[0];
    if (firstEntity === undefined) {
      return {
        turn: { status: 'not_understood', message: messages.invalidChoice },
        session,
      };
    }

    const chosen = firstEntity.candidates.find((candidate) => candidate.record.id === value);
    if (chosen === undefined) {
      return {
        turn: { status: 'not_understood', message: messages.invalidChoice },
        session,
      };
    }

    const field = schema.fields.find((item) => item.key === firstEntity.field);
    const patchValue =
      field?.type === 'lineItems'
        ? appendLineItem(
            session.draft.values[firstEntity.field],
            chosen.record.id,
            firstEntity.quantity ?? 1,
          )
        : chosen.record.id;

    const patched = applyPatch(schema, session.draft, { [firstEntity.field]: patchValue });
    const nextSession: SessionState = {
      ...session,
      draft: patched.draft,
      pending: null,
      entityQueue: session.entityQueue.slice(1),
    };
    return advanceSession(nextSession, schema, ctx, this.deps.handler);
  }

  private async handleEdit(
    patch: Readonly<Record<string, unknown>>,
    section: string | undefined,
    session: SessionState,
    ctx: EngineContext,
  ): Promise<EngineResult> {
    if (session.draft === null) {
      return {
        turn: { status: 'not_understood', message: messages.noActiveDraft },
        session,
      };
    }

    const schema = this.deps.registry.require(session.draft.actionId);
    const patched = applyPatch(
      schema,
      session.draft,
      patch,
      section !== undefined ? { section } : undefined,
    );
    return advanceSession(
      { ...session, draft: patched.draft },
      schema,
      ctx,
      this.deps.handler,
    );
  }

  private async handleConfirm(session: SessionState, ctx: EngineContext): Promise<EngineResult> {
    if (session.draft === null) {
      return {
        turn: { status: 'not_understood', message: messages.noActiveDraft },
        session,
      };
    }

    const schema = this.deps.registry.require(session.draft.actionId);
    const evaluation = evaluateDraft(schema, session.draft.values);
    if (!evaluation.isComplete || schema.kind !== 'mutation') {
      return advanceSession(session, schema, ctx, this.deps.handler);
    }

    assertActionAccess(ctx.tenant, ctx.user, schema.requiredPermission);
    const data = await this.deps.handler.run(schema.id, session.draft.values, ctx);
    return {
      turn: {
        status: 'executed',
        message: messages.executed,
        actionId: schema.id,
        data,
      },
      session: createEmptySession(),
    };
  }
}
