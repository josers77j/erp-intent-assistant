# Privacy & Data Handling

## Guarantees Enforced by Code

1. **100% Volatile Session Context:** Conversation history, active drafts, and optional browser-side API keys (BYOK mode) live exclusively in in-memory Angular signals and vanish on reload or via the "Borrar sesión" action.
2. **No Persistent Browser Storage:** ESLint forbids `localStorage`, `sessionStorage`, and `indexedDB` across all packages and apps.
3. **Zero Content Logging:**
   - `no-console` is enforced across `packages/**`.
   - `UsageMeter` accepts only numeric/enum fields (`requestKey`, `tenantId`, `actionId`, `inputTokens`, `outputTokens`, `credits`, timestamp) — no prompt or entity strings exist on its types.
   - `apps/api` (NestJS stateless proxy) forwards extraction requests without logging request/response bodies.
4. **Catalog Isolation:** Entity catalogs (customers, suppliers, products, users) remain inside the local session/ERP store and are never sent to external LLM providers; entity resolution and disambiguation run deterministically in `@erp-intent/core`.

## External Provider & Browser Caveats

- **Model Providers:** While this project never persists prompts or responses, third-party API retention policies depend on your chosen provider and tier (e.g., free Gemini API tiers may retain data for model improvement, whereas paid tiers or local **Ollama** / **Mock** do not). Use Mock or local Ollama for sensitive data.
- **Optional Voice Input:** Browser Web Speech API (`webkitSpeechRecognition` in Chrome) may stream audio to vendor cloud servers unless on-device recognition is available. Voice input will be opt-in and accompanied by a clear Spanish privacy notice in the UI.
- **Simulated Fiscal Identifiers:** Demo NIT/NRC values in El Salvador format are strictly synthetic; no external tax authority (Hacienda) endpoint is queried.
