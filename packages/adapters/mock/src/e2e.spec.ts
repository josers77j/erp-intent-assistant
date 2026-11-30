import {
  AssistantEngine,
  PERMISSIONS,
  UsageMeter,
  createEmptySession,
  type EngineContext,
} from '@erp-intent/core';
import { describe, expect, it } from 'vitest';
import {
  DEMO_AMBIGUITY_RULES,
  DEMO_ENTITIES,
  DEMO_MOCK_RULES,
  createDemoRegistry,
} from './__fixtures__/demo.js';
import { MockModelAdapter } from './index.js';

function createE2E(): {
  readonly engine: AssistantEngine;
  readonly executed: { readonly actionId: string; readonly values: Readonly<Record<string, unknown>> }[];
} {
  const registry = createDemoRegistry();
  const adapter = new MockModelAdapter({
    rules: DEMO_MOCK_RULES,
    ambiguityRules: DEMO_AMBIGUITY_RULES,
  });
  const meter = new UsageMeter({ generateKey: () => 'e2e-req', now: () => 1 });
  const executed: { readonly actionId: string; readonly values: Readonly<Record<string, unknown>> }[] =
    [];

  const engine = new AssistantEngine({
    registry,
    adapter,
    entities: {
      list(kind) {
        return DEMO_ENTITIES.filter((entity) => entity.kind === kind);
      },
    },
    meter,
    handler: {
      run(actionId, values) {
        executed.push({ actionId, values });
        return { ok: true, actionId };
      },
    },
  });

  return { engine, executed };
}

const CTX: EngineContext = {
  tenant: { tenantId: 'demo', plan: 'PROMO_INCLUDED' },
  user: { userId: 'ana', permissions: PERMISSIONS },
  now: new Date('2026-11-27T18:00:00-06:00'),
  zone: 'America/El_Salvador',
};

describe('AssistantEngine + MockModelAdapter end-to-end', () => {
  it('completes the supplier creation flow with quick reply No and confirm', async () => {
    const { engine, executed } = createE2E();

    const step1 = await engine.handle(
      {
        type: 'text',
        text: 'crear proveedor X, NIT 932932, NRC 8212, correo ventas@x.com, activo',
      },
      createEmptySession(),
      CTX,
    );
    expect(step1.turn.status).toBe('needs_choice');

    const step2 = await engine.handle({ type: 'choice', value: false }, step1.session, CTX);
    expect(step2.turn.status).toBe('ready_to_confirm');

    const step3 = await engine.handle({ type: 'confirm' }, step2.session, CTX);
    expect(step3.turn.status).toBe('executed');
    expect(executed).toHaveLength(1);
    expect(executed[0]).toEqual({
      actionId: 'suppliers.create',
      values: {
        name: 'X',
        nit: '932932',
        nrc: '8212',
        email: 'ventas@x.com',
        status: 'active',
        isTaxpayer: false,
      },
    });
  });

  it('completes the sales order flow by disambiguating filtro and confirming', async () => {
    const { engine, executed } = createE2E();

    const step1 = await engine.handle(
      { type: 'text', text: 'crea una orden de venta para Ana con 2 termos y 1 filtro' },
      createEmptySession(),
      CTX,
    );
    expect(step1.turn.status).toBe('ambiguous');

    const step2 = await engine.handle({ type: 'choice', value: 'prod-2' }, step1.session, CTX);
    expect(step2.turn.status).toBe('ready_to_confirm');

    const step3 = await engine.handle({ type: 'confirm' }, step2.session, CTX);
    expect(step3.turn.status).toBe('executed');
    expect(executed[0]).toEqual({
      actionId: 'sales.create',
      values: {
        customer: 'cust-1',
        lines: [
          { productId: 'prod-1', quantity: 2 },
          { productId: 'prod-2', quantity: 1 },
        ],
      },
    });
  });
});
