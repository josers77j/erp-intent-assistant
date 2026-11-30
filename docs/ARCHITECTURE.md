# Architecture Overview (Phase 1 Baseline)

> Note: This document outlines the target architecture and contracts established in Phase 1. Modules will be populated incrementally in Phases 2–9.

## Core Design Principle

The LLM (`ModelAdapter`) **only performs structured extraction**. It never sees ERP records, never computes dates, never evaluates business validation rules, and never mutates state. All deterministic logic lives in `@erp-intent/core`.

## Folder Structure

```text
erp-intent-assistant/
├─ packages/
│  ├─ core/                    # @erp-intent/core (zod + luxon, framework-agnostic)
│  │  └─ src/
│  │     ├─ schema/            # ActionSchema, FieldSpec, ActionRegistry
│  │     ├─ engine/            # AssistantEngine (validation, dates, disambiguation, drafts)
│  │     ├─ model/             # ModelAdapter interface & prompt builder
│  │     ├─ access/            # 2-tier AccessPolicy (tenant plan + RBAC)
│  │     ├─ metering/          # Anonymous numeric UsageMeter
│  │     └─ i18n/es.ts         # Spanish user-facing messages
│  ├─ adapters/
│  │  ├─ gemini/               # @erp-intent/adapter-gemini
│  │  ├─ openai-compatible/    # @erp-intent/adapter-openai-compatible
│  │  └─ mock/                 # @erp-intent/adapter-mock
│  └─ demo-erp/                # @erp-intent/demo-erp (users, suppliers, purchases, sales, reports)
├─ apps/
│  ├─ web/                     # Angular 21 (standalone, zoneless, signals)
│  └─ api/                     # NestJS 11 stateless API-key proxy
└─ docs/
```

## Implemented & Planned Key Contracts

- **Schema (`packages/core/src/schema`):**
  - `ActionSchema<TDraft>` (defined via `defineAction`), `FieldSpec<TDraft>` (with optional `requiredWhen(draft)`), `ConditionalRule<TDraft>` (`isPending(draft)`, `requiredFieldsFor(answer)`), and `SectionSpec` for partial draft editing.
  - `ActionRegistry`: validates and registers schemas (`DuplicateActionError`, `UnknownActionError`, `InvalidActionSchemaError`), filters permitted actions via `listAllowed(tenant, user)`, and builds JSON-safe `ActionCatalogEntry[]` via `toCatalog()`.
- **Access Policy (`packages/core/src/access`):**
  - `checkAssistantAccess(tenant, user)`, `checkActionAccess(tenant, user, permission)`, and `assertActionAccess(...)` enforcing tenant plan (`PROMO_INCLUDED` vs `LOCKED`) and RBAC (`assistant.access` + module permissions), throwing `ForbiddenError` (`403`) with Spanish messages from `packages/core/src/i18n/es.ts`.
- **Anonymous Metering (`packages/core/src/metering`):**
  - `UsageMeter` (`record`, `list`, `summary`, `reset`) and `defaultCreditPolicy`, tracking only numeric/identifier fields (`requestKey`, `tenantId`, `actionId`, `inputTokens`, `outputTokens`, `credits`, `at`).
- **Engine Building Blocks (`packages/core/src/engine`, Phase 3):**
  - `shared/text`: `normalizeText`, `singularizeToken`, `tokenize`, `levenshtein`.
  - `dates`: `resolvePeriod` (deterministic Spanish date/period parser using `luxon`, emitting editable assumptions and future-period warnings).
  - `disambiguation`: `resolveEntity`, `findMatchingKinds`, `resolveLineItems` (exact, prefix, and non-auto-resolving fuzzy matching).
  - `validation`: `isMissingValue`, `evaluateDraft` (conditional rules, `requiredWhen`, and Spanish Zod error mapping).
  - `drafts`: `coerceFieldValue`, `createDraft`, `applyPatch`, `clearFields`, `answerRule`, `buildDraftView` (immutable draft state & section-scoped editing).
- **Planned (Phases 4 & 6):**
  - `ModelAdapter` & `AssistantEngine`: Accepts an `ExtractionRequest` (utterance + action catalog + optional active draft section metadata) and orchestrates deterministic `AssistantTurn` responses (`needs_choice`, `ambiguous`, `missing_fields`, `ready_to_confirm`, `query_result`, `forbidden`, `not_understood`).
