# erp-intent-assistant

Interactive open-source demo of a **natural-language command assistant** running on top of an **in-memory simulated ERP**. Built with clean architectural boundaries so the reusable core and adapters can later be ported directly into a production Angular + NestJS ERP (Tregra).

> **Language policy:** Code, comments, and documentation are in English. **All user-facing assistant responses, prompts, validation messages, and UI copy are strictly in Spanish (`es-SV`).**

## Goals

- Allow users to write or dictate commands in natural Spanish in any order (creating suppliers, sales/purchase orders, users, or requesting reports) instead of filling forms field by field.
- **Never write blindly:**
  - Ask quick-reply questions for conditional requirements (e.g., `"¿Es contribuyente?"` -> `Sí` / `No`) and list exact missing tax fields.
  - Explicitly disambiguate colliding entities (e.g., two products matching `"filtro"`, or `"Ana"` existing as both customer and supplier).
  - Apply deterministic assumptions on queries/reports (e.g., `"ventas de mayo"` -> current year, 1st to last day of May) and expose them as editable chips.
  - Support partial section edits manually or via follow-up prompts without losing the rest of the draft.

## Architecture & Packages

| Workspace | Package | Role |
|---|---|---|
| `packages/core` | `@erp-intent/core` | Reusable engine: `ActionSchema` registry, deterministic validation/dates/disambiguation, `ModelAdapter` contract, 2-tier `AccessPolicy`, anonymous `UsageMeter`, Spanish `i18n` |
| `packages/adapters/gemini` | `@erp-intent/adapter-gemini` | Gemini 2.5 Flash-Lite adapter (`thinkingBudget: 0`, structured JSON output) |
| `packages/adapters/openai-compatible` | `@erp-intent/adapter-openai-compatible` | OpenAI-compatible adapter (OpenAI, Groq, local Ollama via configurable `baseURL`) |
| `packages/adapters/mock` | `@erp-intent/adapter-mock` | Deterministic offline rule-based adapter (no API key required) |
| `packages/demo-erp` | `@erp-intent/demo-erp` | In-memory ERP modules: Users, Suppliers, Purchases, Sales, Reports |
| `apps/web` | `web` | Angular 21 (standalone, zoneless, signals) interactive demo UI |
| `apps/api` | `api` | NestJS 11 stateless API-key proxy (no prompt/response logging) |

## Privacy & Access Control

- **100% volatile context:** Session state lives strictly in in-memory Angular signals. `localStorage`, `sessionStorage`, `indexedDB`, and `console.*` in core/adapters are banned via ESLint.
- **Anonymous metering:** In-memory counter records only numeric metrics (`requestKey`, `actionId`, estimated tokens/credits), never prompt or response text.
- **2-tier access control:** Tenant plan (`PROMO_INCLUDED` vs `LOCKED`) + user RBAC (`assistant.access` + module permissions), enforced in UI, engine, and simulated ERP services (`403`).

See [docs/ARCHITECTURE.md](./docs/ARCHITECTURE.md), [docs/PRIVACY.md](./docs/PRIVACY.md), and [docs/adr/0001-stack-and-language.md](./docs/adr/0001-stack-and-language.md).

## Quick Start

```bash
pnpm install
pnpm lint
pnpm typecheck
pnpm test
pnpm build
```

For local development, the Angular app serves on `http://localhost:4201` (`pnpm --filter web start`) and the NestJS proxy listens on `http://localhost:3000` (`pnpm --filter api start:dev`).

## Roadmap (10 Phases)

1. Monorepo skeleton, tooling, CI, and documentation (done)
2. `core`: `ActionSchema` registry, `AccessPolicy`, `UsageMeter`, Spanish messages (done)
3. `core/engine`: validation, deterministic date resolution, entity disambiguation, draft editing (done)
4. `adapter-mock` + `AssistantEngine` orchestrator (first end-to-end offline flow) (done)
5. `demo-erp`: 5 in-memory ERP modules with seeded ambiguous cases, tabular report contract (columns, rows, applied assumptions) + JSON export (done)
6. Real adapters: `adapter-gemini` and `adapter-openai-compatible` (contract-tested offline) (done)
7. `apps/web`: Angular 21 assistant chat, dynamic draft form, editable chips, Access Lab, metering panel, sanitized Markdown rendering for assistant messages; report download menu (Excel/PDF/JSON, user picks one or several, generated in-browser, lazy-loaded) via `@erp-intent/report-export` (`exceljs` + `jsPDF`/`jspdf-autotable`); composer textarea auto-grows up to 4 lines with hidden scrollbar and no consecutive blank lines on `Enter` (`⌘/Ctrl+Enter` sends) (done)
8. Optional speech-to-text voice input (omitted for now)
9. `apps/api`: NestJS 11 stateless `POST /assistant/extract` proxy
10. Final open-source documentation, troubleshooting/decisions log, and demo walkthrough

## License

[Apache-2.0](./LICENSE)
