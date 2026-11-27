# ADR 0001: Stack, Repository Layout, and Language Policy

- **Status:** Accepted
- **Date:** 2026-11-27

## Context

`erp-intent-assistant` is an open-source interactive demo designed so its core engine, schema contracts, and model adapters can be ported directly into a production ERP built with Angular and NestJS (Tregra).

## Decisions

1. **Repository & License:** Monorepo at `IA Services/erp-intent-assistant` licensed under **Apache-2.0**.
2. **Package Manager & Toolchain:** `pnpm` workspaces on Node 22+, TypeScript in `strict` mode (`noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`, `noImplicitOverride`).
3. **Dual ESM/CJS Library Builds:** Workspace packages (`packages/core`, `packages/adapters/*`, `packages/demo-erp`) build via `tsup` emitting both ESM and CJS plus `.d.ts` declarations so both Angular 21 (ESM) and NestJS 11 (CommonJS) can consume them seamlessly.
4. **Frontend & Backend:** Angular 21 (standalone, zoneless, signals) in `apps/web` and NestJS 11 stateless API-key proxy in `apps/api` included from v1.
5. **Unified Test Runner:** **Vitest** across all packages and apps (`packages/*`, `apps/api`, and `apps/web` via Angular's Vitest runner).
6. **Language Policy:** Code, comments, ADRs, and repository documentation are written in English; **all user-facing assistant messages, system prompts instructing tone/output, and demo UI copy are strictly in Spanish (`es-SV`)**. Consequently, schema labels/descriptions use plain Spanish strings (in `packages/core/src/i18n/es.ts` and schema definitions) rather than multi-locale `{ es, en }` maps.

## Consequences

- Porting `packages/core` and `packages/adapters/*` into Tregra requires minimal friction.
- NestJS replaces its default Jest setup with Vitest + `unplugin-swc` to preserve `emitDecoratorMetadata` support under a single test runner.
- ESLint enforces zero browser storage usage and zero `console` calls inside `packages/`.
