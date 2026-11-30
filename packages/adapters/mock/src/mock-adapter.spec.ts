import { parseModelExtraction } from '@erp-intent/core';
import { describe, expect, it } from 'vitest';
import { DEMO_AMBIGUITY_RULES, DEMO_MOCK_RULES, createDemoRegistry } from './__fixtures__/demo.js';
import { MockModelAdapter } from './index.js';

describe('MockModelAdapter', () => {
  const registry = createDemoRegistry();
  const catalog = registry.toCatalog(registry.list());
  const adapter = new MockModelAdapter({
    rules: DEMO_MOCK_RULES,
    ambiguityRules: DEMO_AMBIGUITY_RULES,
  });

  it('(a) extracts supplier fields in any order and leaves isTaxpayer unset when unmentioned', async () => {
    const res = await adapter.extract({
      utterance: 'crear proveedor X, NIT 932932, NRC 8212, correo ventas@x.com, activo',
      catalog,
      locale: 'es',
    });

    const parsed = parseModelExtraction(res.extraction);
    expect(parsed.intent).toBe('start_action');
    expect(parsed.actionId).toBe('suppliers.create');
    expect(parsed.fields).toEqual({
      name: 'X',
      nit: '932932',
      nrc: '8212',
      email: 'ventas@x.com',
      status: 'active',
    });
    expect(parsed.fields['isTaxpayer']).toBeUndefined();
  });

  it('(b) extracts user creation fields with raw Spanish role label', async () => {
    const res = await adapter.extract({
      utterance: 'crea el usuario Carlos López correo carlos@demo.test rol caja',
      catalog,
      locale: 'es',
    });

    const parsed = parseModelExtraction(res.extraction);
    expect(parsed.actionId).toBe('users.create');
    expect(parsed.fields).toEqual({
      name: 'Carlos López',
      email: 'carlos@demo.test',
      role: 'caja',
    });
  });

  it('(c) extracts customer and line-item mentions for sales orders', async () => {
    const res = await adapter.extract({
      utterance: 'crea una orden de venta para Ana con 2 termos y 1 filtro',
      catalog,
      locale: 'es',
    });

    const parsed = parseModelExtraction(res.extraction);
    expect(parsed.actionId).toBe('sales.create');
    expect(parsed.mentions).toEqual([
      { field: 'customer', text: 'Ana' },
      { field: 'lines', text: 'termos', quantity: 2 },
      { field: 'lines', text: 'filtro', quantity: 1 },
    ]);
  });

  it('(d) extracts reports.sales with timeExpression', async () => {
    const res = await adapter.extract({
      utterance: 'necesito el reporte de ventas de mayo',
      catalog,
      locale: 'es',
    });

    const parsed = parseModelExtraction(res.extraction);
    expect(parsed.actionId).toBe('reports.sales');
    expect(parsed.timeExpression).toBe('necesito el reporte de ventas de mayo');
  });

  it('(e) returns candidateActionIds for ambiguous order instructions', async () => {
    const res = await adapter.extract({
      utterance: 'crea una orden para Ana',
      catalog,
      locale: 'es',
    });

    const parsed = parseModelExtraction(res.extraction);
    expect(parsed.intent).toBe('start_action');
    expect(parsed.actionId).toBeUndefined();
    expect(parsed.candidateActionIds).toEqual(['sales.create', 'purchases.create']);
  });

  it('(f) returns unknown intent for unrelated chatter', async () => {
    const res = await adapter.extract({
      utterance: 'hola',
      catalog,
      locale: 'es',
    });

    expect(parseModelExtraction(res.extraction)).toEqual({
      intent: 'unknown',
      fields: {},
      mentions: [],
    });
  });

  it('(g) respects filtered catalog and never selects disallowed actions', async () => {
    const noSalesCatalog = catalog.filter((entry) => entry.id !== 'sales.create');
    const res = await adapter.extract({
      utterance: 'crea una orden de venta para Ana con 2 termos y 1 filtro',
      catalog: noSalesCatalog,
      locale: 'es',
    });

    const parsed = parseModelExtraction(res.extraction);
    expect(parsed.actionId).not.toBe('sales.create');
    expect(parsed.intent).toBe('unknown');
  });

  it('(h) extracts edit_draft updates when activeDraft is present', async () => {
    const res = await adapter.extract({
      utterance: 'cambia el correo a nuevo@x.com en contacto',
      catalog,
      activeDraft: { actionId: 'suppliers.create', sections: ['general', 'fiscal', 'contacto'] },
      locale: 'es',
    });

    const parsed = parseModelExtraction(res.extraction);
    expect(parsed.intent).toBe('edit_draft');
    expect(parsed.targetSection).toBe('contacto');
    expect(parsed.fields['email']).toBe('nuevo@x.com');
  });

  it('(i) reports positive estimated token usage', async () => {
    const res = await adapter.extract({
      utterance: 'necesito el reporte de ventas de mayo',
      catalog,
      locale: 'es',
    });

    expect(res.usage.estimated).toBe(true);
    expect(res.usage.inputTokens).toBeGreaterThan(0);
    expect(res.usage.outputTokens).toBeGreaterThan(0);
  });
});
