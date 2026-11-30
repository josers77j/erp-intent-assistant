import { MockModelAdapter } from '@erp-intent/adapter-mock';
import {
  AssistantEngine,
  ForbiddenError,
  PERMISSIONS,
  UsageMeter,
  createEmptySession,
  type EngineContext,
} from '@erp-intent/core';
import { describe, expect, it } from 'vitest';
import { createDemoErp, exportReportToJson, type TabularReport } from './index.js';

const CTX: EngineContext = {
  tenant: { tenantId: 'demo', plan: 'PROMO_INCLUDED' },
  user: { userId: 'ana', permissions: PERMISSIONS },
  now: new Date('2026-11-27T18:00:00-06:00'),
  zone: 'America/El_Salvador',
};

function createAssistantHarness(): {
  readonly erp: ReturnType<typeof createDemoErp>;
  readonly engine: AssistantEngine;
  readonly meter: UsageMeter;
} {
  const erp = createDemoErp();
  const adapter = new MockModelAdapter({
    rules: erp.mockRules,
    ambiguityRules: erp.mockAmbiguityRules,
  });
  const meter = new UsageMeter({ generateKey: () => 'demo-req', now: () => 1000 });
  const engine = new AssistantEngine({
    registry: erp.registry,
    adapter,
    entities: erp.entities,
    meter,
    handler: erp.handler,
  });
  return { erp, engine, meter };
}

function isTabularReport(value: unknown): value is TabularReport {
  return (
    typeof value === 'object' &&
    value !== null &&
    'id' in value &&
    'columns' in value &&
    'rows' in value &&
    'summary' in value
  );
}

describe('demo-erp + AssistantEngine + MockModelAdapter integration', () => {
  it('creates and persists a supplier, a user, and a disambiguated sales order', async () => {
    const { erp, engine } = createAssistantHarness();

    // 1. Supplier flow (quick reply No -> confirm -> persisted)
    const s1 = await engine.handle(
      {
        type: 'text',
        text: 'crear proveedor X, NIT 932932, NRC 8212, correo ventas@x.com, activo',
      },
      createEmptySession(),
      CTX,
    );
    expect(s1.turn.status).toBe('needs_choice');
    const s2 = await engine.handle({ type: 'choice', value: false }, s1.session, CTX);
    expect(s2.turn.status).toBe('ready_to_confirm');
    const s3 = await engine.handle({ type: 'confirm' }, s2.session, CTX);
    expect(s3.turn.status).toBe('executed');
    expect(erp.services.suppliers.list().some((s) => s.name === 'X')).toBe(true);

    // 2. Sales order with "filtro" disambiguation -> persisted
    const o1 = await engine.handle(
      { type: 'text', text: 'crea una orden de venta para Ana con 2 termos y 1 filtro' },
      createEmptySession(),
      CTX,
    );
    expect(o1.turn.status).toBe('ambiguous');
    const o2 = await engine.handle({ type: 'choice', value: 'prod-2' }, o1.session, CTX);
    expect(o2.turn.status).toBe('ready_to_confirm');
    const o3 = await engine.handle({ type: 'confirm' }, o2.session, CTX);
    expect(o3.turn.status).toBe('executed');
    expect(erp.services.sales.list()).toHaveLength(5);

    // 3. User creation -> persisted
    const u1 = await engine.handle(
      { type: 'text', text: 'crea el usuario Carlos López correo carlos@demo.test rol caja' },
      createEmptySession(),
      CTX,
    );
    expect(u1.turn.status).toBe('ready_to_confirm');
    const u2 = await engine.handle({ type: 'confirm' }, u1.session, CTX);
    expect(u2.turn.status).toBe('executed');
    expect(erp.services.users.list().some((u) => u.name === 'Carlos López' && u.role === 'cashier')).toBe(
      true,
    );
  });

  it('executes May sales report returning TabularReport + exportable JSON', async () => {
    const { engine } = createAssistantHarness();

    const res = await engine.handle(
      { type: 'text', text: 'necesito el reporte de ventas de mayo' },
      createEmptySession(),
      CTX,
    );

    expect(res.turn.status).toBe('query_result');
    if (res.turn.status === 'query_result' && isTabularReport(res.turn.data)) {
      const report = res.turn.data;
      expect(report.summary).toEqual({ rowCount: 2, totalAmount: 106.5 });
      expect(res.turn.assumptions.map((a) => a.key)).toEqual(['year', 'from', 'to']);

      const exported = exportReportToJson({ ...report, assumptions: res.turn.assumptions });
      const parsed = JSON.parse(exported) as { assumptions: unknown[]; summary: { rowCount: number } };
      expect(parsed.assumptions).toHaveLength(3);
      expect(parsed.summary.rowCount).toBe(2);
    }
  });

  it('blocks LOCKED tenants and unauthorized users with 403 without mutating stores', async () => {
    const { erp, engine } = createAssistantHarness();

    const lockedRes = await engine.handle(
      { type: 'text', text: 'crea el usuario Carlos López correo carlos@demo.test rol caja' },
      createEmptySession(),
      { ...CTX, tenant: { tenantId: 'demo', plan: 'LOCKED' } },
    );
    expect(lockedRes.turn).toMatchObject({ status: 'forbidden', httpStatus: 403 });

    const noAssistantRes = await engine.handle(
      { type: 'text', text: 'crea el usuario Carlos López correo carlos@demo.test rol caja' },
      createEmptySession(),
      { ...CTX, user: { userId: 'u2', permissions: ['users.create'] } },
    );
    expect(noAssistantRes.turn).toMatchObject({ status: 'forbidden', httpStatus: 403 });

    const restrictedCtx: EngineContext = {
      ...CTX,
      user: { userId: 'u3', permissions: ['assistant.access', 'reports.view'] },
    };
    const filteredOutRes = await engine.handle(
      { type: 'text', text: 'crea el usuario Carlos López correo carlos@demo.test rol caja' },
      createEmptySession(),
      restrictedCtx,
    );
    expect(filteredOutRes.turn).toMatchObject({ status: 'forbidden', httpStatus: 403 });
    expect(filteredOutRes.turn.message).toContain('administrador');

    expect(() =>
      erp.services.users.create(restrictedCtx, {
        name: 'Carlos López',
        email: 'carlos@demo.test',
        role: 'cashier',
      }),
    ).toThrow(ForbiddenError);
    expect(erp.services.users.list()).toHaveLength(3);
  });

  it('understands flexible report phrasing, multi-turn period replies, and typo-tolerant natural language', async () => {
    const { engine } = createAssistantHarness();

    const step1 = await engine.handle(
      { type: 'text', text: 'quiero generar un reporte' },
      createEmptySession(),
      CTX,
    );
    expect(step1.turn.status).toBe('missing_fields');
    expect(step1.turn.message).toContain('Período');
    expect(step1.turn.message).not.toContain('No reconocí el período');

    const step2 = await engine.handle({ type: 'text', text: 'mayo' }, step1.session, CTX);
    expect(step2.turn.status).toBe('query_result');

    const typoSupplier = await engine.handle(
      { type: 'text', text: 'hola, quiero generar un proovedor' },
      createEmptySession(),
      CTX,
    );
    expect(typoSupplier.turn.status).toBe('needs_choice');
    if (typoSupplier.turn.status === 'needs_choice') {
      expect(typoSupplier.turn.draft?.actionId).toBe('suppliers.create');
    }
  });
});
