import { describe, expect, it } from 'vitest';
import {
  TEST_ENTITY_RECORDS,
  purchaseCreateAction,
  salesCreateAction,
  salesReportAction,
  supplierCreateAction,
} from '../../__fixtures__/actions.js';
import { PERMISSIONS, type TenantContext, type UserContext } from '../../access/permissions.js';
import { messages } from '../../i18n/es.js';
import { UsageMeter } from '../../metering/usage-meter.js';
import type { ExtractionResponse, ModelAdapter } from '../../model/types.js';
import { ActionRegistry } from '../../schema/action-registry.js';
import type { EntityKind } from '../../schema/types.js';
import type { EntityRecord } from '../disambiguation/resolve-entity.js';
import {
  AssistantEngine,
  createEmptySession,
  type ActionHandler,
  type EngineContext,
  type EntityProvider,
} from './index.js';

type QueuedResult = { readonly kind: 'ok'; readonly response: ExtractionResponse } | { readonly kind: 'throw'; readonly error: Error };

class FakeAdapter implements ModelAdapter {
  readonly id = 'fake';
  calls = 0;
  private readonly queue: QueuedResult[] = [];

  enqueue(extraction: unknown, tokens = { inputTokens: 120, outputTokens: 40 }): void {
    this.queue.push({
      kind: 'ok',
      response: {
        extraction,
        usage: { ...tokens, estimated: true },
      },
    });
  }

  enqueueError(error: Error): void {
    this.queue.push({ kind: 'throw', error });
  }

  async extract(): Promise<ExtractionResponse> {
    this.calls += 1;
    const next = this.queue.shift();
    if (next === undefined) {
      throw new Error('FakeAdapter queue is empty');
    }
    if (next.kind === 'throw') {
      throw next.error;
    }
    return next.response;
  }
}

class FakeHandler implements ActionHandler {
  readonly calls: { readonly actionId: string; readonly values: Readonly<Record<string, unknown>> }[] = [];

  run(actionId: string, values: Readonly<Record<string, unknown>>): unknown {
    this.calls.push({ actionId, values });
    if (actionId === 'reports.sales') {
      return { rows: [{ order: 'OV-101', total: 100 }] };
    }
    return { id: 'new-1' };
  }
}

const ENTITY_PROVIDER: EntityProvider = {
  list(kind: EntityKind): readonly EntityRecord[] {
    return TEST_ENTITY_RECORDS.filter((record) => record.kind === kind);
  },
};

const PROMO_TENANT: TenantContext = { tenantId: 't-1', plan: 'PROMO_INCLUDED' };
const LOCKED_TENANT: TenantContext = { tenantId: 't-2', plan: 'LOCKED' };
const ADMIN_USER: UserContext = { userId: 'u-1', permissions: PERMISSIONS };
const NOW = new Date('2026-11-27T18:00:00-06:00');
const CTX: EngineContext = {
  tenant: PROMO_TENANT,
  user: ADMIN_USER,
  now: NOW,
  zone: 'America/El_Salvador',
};

function createTestHarness(): {
  readonly engine: AssistantEngine;
  readonly adapter: FakeAdapter;
  readonly meter: UsageMeter;
  readonly handler: FakeHandler;
} {
  const registry = new ActionRegistry();
  registry.register(supplierCreateAction);
  registry.register(salesCreateAction);
  registry.register(purchaseCreateAction);
  registry.register(salesReportAction);

  const adapter = new FakeAdapter();
  const meter = new UsageMeter({ generateKey: () => 'req-1', now: () => 1000 });
  const handler = new FakeHandler();
  const engine = new AssistantEngine({
    registry,
    adapter,
    entities: ENTITY_PROVIDER,
    meter,
    handler,
  });

  return { engine, adapter, meter, handler };
}

describe('AssistantEngine', () => {
  it('1. denies LOCKED tenant before calling adapter or recording usage', async () => {
    const { engine, adapter, meter } = createTestHarness();
    const res = await engine.handle(
      { type: 'text', text: 'crear proveedor X' },
      createEmptySession(),
      { ...CTX, tenant: LOCKED_TENANT },
    );

    expect(res.turn).toEqual({
      status: 'forbidden',
      message: messages.accessTenantLocked,
      httpStatus: 403,
    });
    expect(adapter.calls).toBe(0);
    expect(meter.list()).toHaveLength(0);
  });

  it('2-3. asks isTaxpayer conditional choice and lists missing tax labels when true without calling model again', async () => {
    const { engine, adapter, meter } = createTestHarness();
    adapter.enqueue({
      intent: 'start_action',
      actionId: 'suppliers.create',
      fields: { name: 'X', status: 'active', email: 'ventas@x.com' },
      mentions: [],
    });

    const turn1 = await engine.handle(
      { type: 'text', text: 'crear proveedor X, correo ventas@x.com, activo' },
      createEmptySession(),
      CTX,
    );

    expect(turn1.turn.status).toBe('needs_choice');
    if (turn1.turn.status === 'needs_choice') {
      expect(turn1.turn.options.map((o) => o.label)).toEqual(['Sí', 'No']);
    }
    expect(meter.list()).toHaveLength(1);
    expect(meter.list()[0]?.actionId).toBe('suppliers.create');

    const turn2 = await engine.handle({ type: 'choice', value: true }, turn1.session, CTX);
    expect(turn2.turn.status).toBe('missing_fields');
    if (turn2.turn.status === 'missing_fields') {
      expect(turn2.turn.message).toContain('NIT');
      expect(turn2.turn.message).toContain('NRC');
      expect(turn2.turn.message).toContain('Actividad económica');
      expect(turn2.turn.missingFields).toEqual(['nit', 'nrc', 'economicActivity']);
    }
    expect(meter.list()).toHaveLength(1);
  });

  it('4. reaches ready_to_confirm when isTaxpayer is false and executes handler on confirm', async () => {
    const { engine, adapter, handler } = createTestHarness();
    adapter.enqueue({
      intent: 'start_action',
      actionId: 'suppliers.create',
      fields: { name: 'X', status: 'active', email: 'ventas@x.com' },
      mentions: [],
    });

    const turn1 = await engine.handle({ type: 'text', text: 'crear proveedor X' }, createEmptySession(), CTX);
    const turn2 = await engine.handle({ type: 'choice', value: false }, turn1.session, CTX);
    expect(turn2.turn.status).toBe('ready_to_confirm');

    const turn3 = await engine.handle({ type: 'confirm' }, turn2.session, CTX);
    expect(turn3.turn).toEqual({
      status: 'executed',
      message: messages.executed,
      actionId: 'suppliers.create',
      data: { id: 'new-1' },
    });
    expect(handler.calls).toHaveLength(1);
    expect(handler.calls[0]?.values).toMatchObject({
      name: 'X',
      status: 'active',
      email: 'ventas@x.com',
      isTaxpayer: false,
    });
    expect(turn3.session).toEqual(createEmptySession());
  });

  it('5. returns 403 forbidden on confirm when user lacks permission and does not call handler', async () => {
    const { engine, adapter, handler } = createTestHarness();
    adapter.enqueue({
      intent: 'start_action',
      actionId: 'suppliers.create',
      fields: { name: 'X', status: 'active', email: 'ventas@x.com', isTaxpayer: false },
      mentions: [],
    });

    const turn1 = await engine.handle({ type: 'text', text: 'crear proveedor X' }, createEmptySession(), CTX);
    expect(turn1.turn.status).toBe('ready_to_confirm');

    const restrictedCtx: EngineContext = {
      ...CTX,
      user: { userId: 'u-2', permissions: ['assistant.access', 'reports.view'] },
    };
    const turn2 = await engine.handle({ type: 'confirm' }, turn1.session, restrictedCtx);
    expect(turn2.turn).toEqual({
      status: 'forbidden',
      message: messages.accessPermissionMissing,
      httpStatus: 403,
    });
    expect(handler.calls).toHaveLength(0);
  });

  it('6. disambiguates sales line items and resolves customer before confirming', async () => {
    const { engine, adapter } = createTestHarness();
    adapter.enqueue({
      intent: 'start_action',
      actionId: 'sales.create',
      fields: {},
      mentions: [
        { field: 'customer', text: 'Ana' },
        { field: 'lines', text: 'termos', quantity: 2 },
        { field: 'lines', text: 'filtro', quantity: 1 },
      ],
    });

    const turn1 = await engine.handle(
      { type: 'text', text: 'crea una orden de venta para Ana con 2 termos y 1 filtro' },
      createEmptySession(),
      CTX,
    );
    expect(turn1.turn.status).toBe('ambiguous');
    if (turn1.turn.status === 'ambiguous') {
      expect(turn1.turn.options.map((o) => o.label)).toEqual([
        'Filtro de agua 5L — FIL-001',
        'Filtro de café reutilizable — FIL-002',
      ]);
    }

    const turn2 = await engine.handle({ type: 'choice', value: 'prod-2' }, turn1.session, CTX);
    expect(turn2.turn.status).toBe('ready_to_confirm');
    if (turn2.turn.status === 'ready_to_confirm') {
      expect(turn2.session.draft?.values).toEqual({
        customer: 'cust-1',
        lines: [
          { productId: 'prod-1', quantity: 2 },
          { productId: 'prod-2', quantity: 1 },
        ],
      });
    }
  });

  it('7. runs query actions immediately and returns assumptions', async () => {
    const { engine, adapter } = createTestHarness();
    adapter.enqueue({
      intent: 'start_action',
      actionId: 'reports.sales',
      fields: {},
      mentions: [],
      timeExpression: 'ventas de mayo',
    });

    const res = await engine.handle(
      { type: 'text', text: 'necesito el reporte de ventas de mayo' },
      createEmptySession(),
      CTX,
    );

    expect(res.turn.status).toBe('query_result');
    if (res.turn.status === 'query_result') {
      expect(res.turn.actionId).toBe('reports.sales');
      expect(res.turn.data).toEqual({ rows: [{ order: 'OV-101', total: 100 }] });
      expect(res.turn.assumptions.map((a) => a.key)).toEqual(['year', 'from', 'to']);
    }
    expect(res.session).toEqual(createEmptySession());
  });

  it('8. asks user to pick between candidateActionIds and resolves supplier on choice', async () => {
    const { engine, adapter } = createTestHarness();
    adapter.enqueue({
      intent: 'start_action',
      candidateActionIds: ['sales.create', 'purchases.create'],
      fields: {},
      mentions: [
        { field: 'supplier', text: 'Ana' },
        { field: 'lines', text: 'termos', quantity: 2 },
      ],
    });

    const turn1 = await engine.handle(
      { type: 'text', text: 'crea una orden para Ana con 2 termos' },
      createEmptySession(),
      CTX,
    );
    expect(turn1.turn.status).toBe('needs_choice');
    if (turn1.turn.status === 'needs_choice') {
      expect(turn1.turn.draft).toBeNull();
      expect(turn1.turn.options.map((o) => o.value)).toEqual(['sales.create', 'purchases.create']);
    }

    const turn2 = await engine.handle(
      { type: 'choice', value: 'purchases.create' },
      turn1.session,
      CTX,
    );
    expect(turn2.turn.status).toBe('ready_to_confirm');
    expect(turn2.session.draft?.values).toEqual({
      supplier: 'supp-1',
      lines: [{ productId: 'prod-1', quantity: 2 }],
    });
  });

  it('9-10. supports manual section edit and text edit_draft targeting a section', async () => {
    const { engine, adapter } = createTestHarness();
    adapter.enqueue({
      intent: 'start_action',
      actionId: 'suppliers.create',
      fields: { name: 'X', status: 'active', email: 'ventas@x.com', isTaxpayer: true },
      mentions: [],
    });

    const turn1 = await engine.handle({ type: 'text', text: 'crear proveedor X' }, createEmptySession(), CTX);

    const turn2 = await engine.handle(
      { type: 'edit', section: 'fiscal', patch: { nit: '932932', email: 'ignorado@x.com' } },
      turn1.session,
      CTX,
    );
    expect(turn2.session.draft?.values).toMatchObject({
      name: 'X',
      nit: '932932',
      email: 'ventas@x.com',
    });

    adapter.enqueue({
      intent: 'edit_draft',
      actionId: 'suppliers.create',
      targetSection: 'contacto',
      fields: { email: 'nuevo@x.com', name: 'Ignorado' },
      mentions: [],
    });

    const turn3 = await engine.handle(
      { type: 'text', text: 'cambia el correo a nuevo@x.com' },
      turn2.session,
      CTX,
    );
    expect(turn3.session.draft?.values).toMatchObject({
      name: 'X',
      email: 'nuevo@x.com',
      nit: '932932',
    });
  });

  it('11-12. handles invalid model output (meters null actionId) and adapter errors (no metering)', async () => {
    const { engine, adapter, meter } = createTestHarness();

    adapter.enqueue({ bad: 'shape' });
    const badRes = await engine.handle({ type: 'text', text: 'hola' }, createEmptySession(), CTX);
    expect(badRes.turn).toEqual({ status: 'not_understood', message: messages.notUnderstood });
    expect(meter.list()).toHaveLength(1);
    expect(meter.list()[0]?.actionId).toBeNull();

    adapter.enqueueError(new Error('network down'));
    const errRes = await engine.handle({ type: 'text', text: 'hola' }, createEmptySession(), CTX);
    expect(errRes.turn).toEqual({
      status: 'not_understood',
      message: messages.assistantUnavailable,
    });
    expect(meter.list()).toHaveLength(1);
  });

  it('13-16. rejects invalid choices cleanly, discards draft, surfaces not-found entity notes, and preserves session immutability', async () => {
    const { engine, adapter } = createTestHarness();
    adapter.enqueue({
      intent: 'start_action',
      actionId: 'sales.create',
      fields: {},
      mentions: [
        { field: 'customer', text: 'Desconocido' },
        { field: 'lines', text: 'filtro', quantity: 1 },
      ],
    });

    const initial = createEmptySession();
    const initialSnap = structuredClone(initial);

    const turn1 = await engine.handle(
      { type: 'text', text: 'orden de venta para Desconocido con 1 filtro' },
      initial,
      CTX,
    );
    expect(initial).toEqual(initialSnap);
    expect(turn1.turn.status).toBe('ambiguous');
    expect(turn1.turn.message).toContain('No encontré «Desconocido».');

    const turn1Snap = structuredClone(turn1.session);
    const badChoice = await engine.handle({ type: 'choice', value: 'invalid-id' }, turn1.session, CTX);
    expect(badChoice.turn).toEqual({ status: 'not_understood', message: messages.invalidChoice });
    expect(badChoice.session).toEqual(turn1Snap);

    const discarded = await engine.handle({ type: 'discard' }, turn1.session, CTX);
    expect(discarded.turn).toEqual({ status: 'discarded', message: messages.discarded });
    expect(discarded.session).toEqual(createEmptySession());
  });
});
