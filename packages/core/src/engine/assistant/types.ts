import type { Permission, TenantContext, UserContext } from '../../access/permissions.js';
import type { QuotaStatus, UsageMeter } from '../../metering/usage-meter.js';
import type { ModelAdapter, ModelExtraction } from '../../model/index.js';
import type { ActionRegistry } from '../../schema/action-registry.js';
import type { EntityKind, QuickOption, QuickValue } from '../../schema/types.js';
import type { Assumption } from '../dates/resolve-period.js';
import type { EntityCandidate, EntityRecord } from '../disambiguation/resolve-entity.js';
import type { DraftState, DraftView } from '../drafts/drafts.js';

export interface FaqEntry {
  readonly id: string;
  readonly question: string;
  readonly keywords: readonly string[];
  readonly answer: string;
  readonly requiredPermission?: Permission;
}

export interface EngineContext {
  readonly tenant: TenantContext;
  readonly user: UserContext;
  readonly now: Date;
  readonly zone?: string;
}

export interface EntityProvider {
  list(kind: EntityKind): readonly EntityRecord[];
}

export interface ActionHandler {
  run(
    actionId: string,
    values: Readonly<Record<string, unknown>>,
    ctx: EngineContext,
  ): unknown | Promise<unknown>;
}

export interface AssistantEngineDeps {
  readonly registry: ActionRegistry;
  readonly adapter: ModelAdapter;
  readonly entities: EntityProvider;
  readonly meter: UsageMeter;
  readonly handler: ActionHandler;
  readonly faqs?: readonly FaqEntry[];
}

export interface PendingEntity {
  readonly field: string;
  readonly text: string;
  readonly quantity?: number;
  readonly candidates: readonly EntityCandidate[];
}

export type PendingQuestion =
  | { readonly kind: 'rule'; readonly ruleId: string }
  | { readonly kind: 'entity' }
  | {
      readonly kind: 'action';
      readonly candidateActionIds: readonly string[];
      readonly extraction: ModelExtraction;
    };

export interface SessionState {
  readonly draft: DraftState | null;
  readonly pending: PendingQuestion | null;
  readonly entityQueue: readonly PendingEntity[];
  readonly assumptions: readonly Assumption[];
  readonly notes: readonly string[];
  readonly faqMenuIds?: readonly string[];
}

export type UserInput =
  | { readonly type: 'text'; readonly text: string }
  | { readonly type: 'choice'; readonly value: QuickValue }
  | {
      readonly type: 'edit';
      readonly patch: Readonly<Record<string, unknown>>;
      readonly section?: string;
    }
  | { readonly type: 'confirm' }
  | { readonly type: 'discard' };

export type AssistantTurn =
  | {
      readonly status: 'needs_choice';
      readonly message: string;
      readonly options: readonly QuickOption[];
      readonly draft: DraftView | null;
    }
  | {
      readonly status: 'ambiguous';
      readonly message: string;
      readonly options: readonly QuickOption[];
      readonly draft: DraftView;
    }
  | {
      readonly status: 'missing_fields';
      readonly message: string;
      readonly missingFields: readonly string[];
      readonly draft: DraftView;
    }
  | {
      readonly status: 'ready_to_confirm';
      readonly message: string;
      readonly draft: DraftView;
    }
  | {
      readonly status: 'query_result';
      readonly message: string;
      readonly actionId: string;
      readonly data: unknown;
      readonly assumptions: readonly Assumption[];
    }
  | {
      readonly status: 'executed';
      readonly message: string;
      readonly actionId: string;
      readonly data: unknown;
    }
  | {
      readonly status: 'forbidden';
      readonly message: string;
      readonly httpStatus: 403;
    }
  | {
      readonly status: 'quota_exceeded';
      readonly message: string;
      readonly httpStatus: 429;
      readonly quota: QuotaStatus;
    }
  | {
      readonly status: 'not_understood';
      readonly message: string;
      readonly suggestions?: readonly QuickOption[];
    }
  | {
      readonly status: 'info';
      readonly message: string;
      readonly suggestions?: readonly QuickOption[];
    }
  | { readonly status: 'discarded'; readonly message: string };

export interface EngineResult {
  readonly turn: AssistantTurn;
  readonly session: SessionState;
}
