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

## Planned Key Contracts

- `ActionSchema<TDraft>`: Declares action metadata, Spanish descriptions/labels, `sections` for partial editing, `FieldSpec` definitions, `ConditionalRule` quick questions, and a `zod` schema for final validation.
- `ModelAdapter`: Accepts an `ExtractionRequest` (utterance + action catalog JSON schemas + optional active draft section metadata) and returns a `ModelExtraction` plus token usage metrics.
- `AssistantTurn`: Discriminated union returned by the deterministic engine (`needs_choice`, `ambiguous`, `missing_fields`, `ready_to_confirm`, `query_result`, `forbidden`, `not_understood`).
