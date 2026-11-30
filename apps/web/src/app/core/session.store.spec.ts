import { TestBed } from '@angular/core/testing';
import { AssistantSessionStore } from './session.store';

describe('AssistantSessionStore', () => {
  let store: AssistantSessionStore;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [AssistantSessionStore] });
    store = TestBed.inject(AssistantSessionStore);
    store.resetAllDemoData();
  });

  it('completes the supplier flow and persists the new supplier in memory', async () => {
    await store.sendText('crear proveedor X, NIT 932932, NRC 8212, correo ventas@x.com, activo');
    expect(store.activeDraftView()).not.toBeNull();
    expect(store.usageSummary().requests).toBe(1);

    await store.chooseOption(false);
    expect(store.activeDraftView()?.evaluation.isComplete).toBe(true);
    expect(store.usageSummary().requests).toBe(1);

    await store.confirmDraft();
    expect(store.activeDraftView()).toBeNull();
    expect(store.suppliersList().some((s) => s.name === 'X')).toBe(true);
  });

  it('disambiguates sales products and persists the created sales order', async () => {
    await store.sendText('crea una orden de venta para Ana con 2 termos y 1 filtro');
    const lastBeforeChoice = store.messages()[store.messages().length - 1];
    expect(lastBeforeChoice?.kind).toBe('ambiguous');
    expect(lastBeforeChoice?.options?.length).toBe(2);

    await store.chooseOption('prod-2');
    expect(store.activeDraftView()?.evaluation.isComplete).toBe(true);

    await store.confirmDraft();
    expect(store.salesList()).toHaveLength(5);
  });

  it('recomputes May report assumptions locally at 0 extra credits', async () => {
    await store.sendText('necesito el reporte de ventas de mayo');
    const requestsBefore = store.usageSummary().requests;
    const creditsBefore = store.usageSummary().credits;

    const reportMsg = store.messages().find((m) => m.kind === 'query_result');
    expect(reportMsg?.report?.summary.rowCount).toBe(2);

    if (reportMsg !== undefined) {
      store.recomputeReport(
        reportMsg.id,
        { from: '2026-10-01', to: '2026-10-31' },
        [
          { key: 'from', label: 'Desde', value: '2026-10-01', display: '01/10/2026', editable: true },
          { key: 'to', label: 'Hasta', value: '2026-10-31', display: '31/10/2026', editable: true },
        ],
      );
    }

    const updated = store.messages().find((m) => m.id === reportMsg?.id);
    expect(updated?.report?.summary.rowCount).toBe(1);
    expect(store.usageSummary().requests).toBe(requestsBefore);
    expect(store.usageSummary().credits).toBe(creditsBefore);
  });

  it('enforces 2-tier access control and wipes volatile state on clearSession()', async () => {
    store.geminiApiKey.set('secret-key');
    await store.sendText('hola');
    expect(store.messages()).toHaveLength(2);

    store.clearSession();
    expect(store.messages()).toHaveLength(0);
    expect(store.geminiApiKey()).toBe('');
    expect(store.activeDraftView()).toBeNull();

    store.setTenantPlan('LOCKED');
    expect(store.canUseAssistant()).toBe(false);
    store.testDirectServiceCall('suppliers');
    expect(store.lastDirectTestResult()).toContain('403 Forbidden');
  });

  it('maps Gemini HTTP 429 errors to a clear quota message in the chat', async () => {
    const originalFetch = globalThis.fetch;
    globalThis.fetch = async (): ReturnType<typeof fetch> =>
      new Response(JSON.stringify({ error: { message: 'Quota exceeded' } }), { status: 429 });

    try {
      store.adapterKind.set('gemini');
      store.geminiApiKey.set('dummy-api-key');

      await store.sendText('necesito el reporte de ventas de mayo');

      const lastMsg = store.messages()[store.messages().length - 1];
      expect(lastMsg?.role).toBe('assistant');
      expect(lastMsg?.kind).toBe('error');
      expect(lastMsg?.markdown).toContain('HTTP 429');
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it('tests Gemini connection without polluting chat messages or usage meter', async () => {
    const originalFetch = globalThis.fetch;
    globalThis.fetch = async (): ReturnType<typeof fetch> =>
      new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: JSON.stringify({
                      intent: 'unknown',
                      fields: [],
                      mentions: [],
                    }),
                  },
                ],
              },
            },
          ],
        }),
        { status: 200 },
      );

    try {
      store.adapterKind.set('gemini');
      store.geminiApiKey.set('dummy-api-key');

      await store.testModelConnection();

      expect(store.modelTestStatus()).toBe('ok');
      expect(store.modelTestMessage()).toContain('Conexión exitosa');
      expect(store.messages()).toHaveLength(0);
      expect(store.usageSummary().requests).toBe(0);
      expect(store.usageSummary().credits).toBe(0);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it('reports HTTP 401 during connection test and resets when cleared', async () => {
    const originalFetch = globalThis.fetch;
    globalThis.fetch = async (): ReturnType<typeof fetch> =>
      new Response(JSON.stringify({ error: { message: 'Invalid API key' } }), { status: 401 });

    try {
      store.adapterKind.set('gemini');
      store.geminiApiKey.set('bad-key');

      await store.testModelConnection();

      expect(store.modelTestStatus()).toBe('error');
      expect(store.modelTestMessage()).toContain('HTTP 401');

      store.resetModelConnectionStatus();
      expect(store.modelTestStatus()).toBe('idle');
      expect(store.modelTestMessage()).toBeNull();
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it('loads compatible Gemini models, filters Free Tier candidates, and selects the top option', async () => {
    expect(store.geminiModel()).toBe('gemini-3.5-flash-lite');
    expect(store.visibleGeminiModels().map((m) => m.id)).toContain('gemini-4-hydrogen');
    expect(store.visibleGeminiModels().map((m) => m.id)).toContain('gemma-4');

    const originalFetch = globalThis.fetch;
    globalThis.fetch = async (): ReturnType<typeof fetch> =>
      new Response(
        JSON.stringify({
          models: [
            {
              name: 'models/gemini-2.5-pro',
              displayName: 'Gemini 2.5 Pro',
              supportedGenerationMethods: ['generateContent'],
            },
            {
              name: 'models/gemini-4-hydrogen',
              displayName: 'Gemini 4 Hydrogen',
              supportedGenerationMethods: ['generateContent'],
            },
            {
              name: 'models/gemini-3.1-flash-lite',
              displayName: 'Gemini 3.1 Flash-Lite',
              supportedGenerationMethods: ['generateContent'],
            },
          ],
        }),
        { status: 200 },
      );

    try {
      store.adapterKind.set('gemini');
      store.geminiApiKey.set('valid-key');

      await store.loadGeminiModels();

      expect(store.geminiModelsError()).toBeNull();
      expect(store.visibleGeminiModels().map((m) => m.id)).toEqual([
        'gemini-3.1-flash-lite',
        'gemini-4-hydrogen',
      ]);
      expect(store.geminiModel()).toBe('gemini-3.1-flash-lite');

      store.setGeminiFreeOnly(false);
      expect(store.visibleGeminiModels().map((m) => m.id)).toEqual([
        'gemini-3.1-flash-lite',
        'gemini-4-hydrogen',
        'gemini-2.5-pro',
      ]);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it('filters allowedActions for cashier and reports 403 contact-admin message on restricted operations', async () => {
    store.selectUserPreset('cashier');
    expect(store.allowedActions().map((action) => action.id)).toEqual([
      'sales.create',
      'reports.sales',
    ]);

    await store.sendText('crear proveedor X');
    const lastMsg = store.messages()[store.messages().length - 1];
    expect(lastMsg?.role).toBe('assistant');
    expect(lastMsg?.kind).toBe('error');
    expect(lastMsg?.markdown).toContain('403');
    expect(lastMsg?.markdown).toContain('administrador');
  });

  it('answers 0-credit user field-requirement questions without incrementing usage', async () => {
    await store.sendText('¿qué datos debo pasarte para crear un usuario?');

    const lastMsg = store.messages()[store.messages().length - 1];
    expect(lastMsg?.role).toBe('assistant');
    expect(lastMsg?.kind).toBe('text');
    expect(lastMsg?.markdown).toContain('Nombre');
    expect(lastMsg?.markdown).toContain('Correo');
    expect(lastMsg?.markdown).toContain('Rol');
    expect(store.usageSummary().requests).toBe(0);
    expect(store.usageSummary().credits).toBe(0);
  });

  it('displays Spanish enum labels in chat bullets and enforces FREE_TIER -> PAY_AS_YOU_GO quotas', async () => {
    await store.sendText('crear proveedor X, NIT 932932, NRC 8212, correo ventas@x.com, activo');
    const firstTurn = store.messages()[store.messages().length - 1];
    expect(firstTurn?.markdown).toContain('**Estado:** Activo');
    expect(firstTurn?.markdown).not.toContain('**Estado:** active');

    for (let i = 0; i < 4; i += 1) {
      await store.sendText('necesito el reporte de ventas de mayo');
    }
    expect(store.quotaStatus()?.usedCredits).toBe(5);
    expect(store.quotaStatus()?.exceeded).toBe(true);

    await store.sendText('necesito el reporte de ventas de mayo');
    const blockedMsg = store.messages()[store.messages().length - 1];
    expect(blockedMsg?.kind).toBe('error');
    expect(blockedMsg?.markdown).toContain('429');
    expect(store.usageSummary().requests).toBe(5);

    store.setLabPlanPreset('PAY_AS_YOU_GO');
    expect(store.quotaStatus()?.exceeded).toBe(false);
    await store.sendText('necesito el reporte de ventas de mayo');
    expect(store.usageSummary().requests).toBe(6);
    expect(store.quotaStatus()?.overageCredits).toBe(1);
    expect(store.quotaStatus()?.estimatedOverageUsd).toBe(0.01);
  });

  it('guides FAQ doubts by number at 0 credits and records live events for SaaS monitoring', async () => {
    await store.sendText('tengo una duda');
    const menuMsg = store.messages()[store.messages().length - 1];
    expect(menuMsg?.kind).toBe('text');
    expect(menuMsg?.markdown).toContain('1.');
    expect(store.usageSummary().requests).toBe(0);

    await store.sendText('1');
    const answerMsg = store.messages()[store.messages().length - 1];
    expect(answerMsg?.kind).toBe('text');
    expect(answerMsg?.markdown).toContain('Confirmar y crear');
    expect(store.usageSummary().requests).toBe(0);

    await store.sendText('necesito el reporte de ventas de mayo');
    expect(store.usageRecords()).toHaveLength(1);
    expect(store.usageRecords()[0]?.actionId).toBe('reports.sales');
  });
});
