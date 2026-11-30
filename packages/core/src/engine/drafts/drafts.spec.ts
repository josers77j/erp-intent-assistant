import { describe, expect, it } from 'vitest';
import { supplierCreateAction } from '../../__fixtures__/actions.js';
import {
  UnknownRuleError,
  answerRule,
  applyPatch,
  buildDraftView,
  clearFields,
  createDraft,
  formatDraftFieldValue,
} from './index.js';

describe('drafts management', () => {
  it('creates a draft, coerces enum/boolean/email values, and ignores unknown keys', () => {
    const result = createDraft(supplierCreateAction, {
      name: '  Proveedor X  ',
      status: 'Activo',
      isTaxpayer: 'sí',
      email: '  VENTAS@X.COM ',
      foo: 'ignored',
    });

    expect(result.applied).toEqual(['name', 'status', 'isTaxpayer', 'email']);
    expect(result.ignored).toEqual(['foo']);
    expect(result.draft.values).toEqual({
      name: 'Proveedor X',
      status: 'active',
      isTaxpayer: true,
      email: 'ventas@x.com',
    });
    expect(result.draft.ruleAnswers).toEqual({ 'supplier.isTaxpayer': true });
  });

  it('applies section-scoped patches without overwriting other sections or mutating inputs', () => {
    const initial = createDraft(supplierCreateAction, {
      name: 'Proveedor X',
      status: 'active',
      email: 'ventas@x.com',
      isTaxpayer: true,
    }).draft;

    const beforeSnapshot = structuredClone(initial);
    const patchInput = { nit: '932932', email: 'otro@x.com', nrc: null, status: undefined };
    const beforePatch = structuredClone(patchInput);

    const patched = applyPatch(supplierCreateAction, initial, patchInput, { section: 'fiscal' });

    expect(initial).toEqual(beforeSnapshot);
    expect(patchInput).toEqual(beforePatch);
    expect(patched.applied).toEqual(['nit']);
    expect(patched.ignored).toEqual(['email', 'nrc', 'status']);
    expect(patched.draft.values).toEqual({
      name: 'Proveedor X',
      status: 'active',
      email: 'ventas@x.com',
      isTaxpayer: true,
      nit: '932932',
    });
  });

  it('handles answerRule, validation errors, and clearFields', () => {
    const start = createDraft(supplierCreateAction, {
      name: 'Proveedor X',
      status: 'active',
      email: 'ventas@x.com',
    }).draft;

    const answered = answerRule(supplierCreateAction, start, 'supplier.isTaxpayer', false);
    expect(answered.values['isTaxpayer']).toBe(false);
    expect(answered.ruleAnswers['supplier.isTaxpayer']).toBe(false);

    expect(() =>
      answerRule(supplierCreateAction, start, 'unknown.rule', true),
    ).toThrow(UnknownRuleError);

    expect(() =>
      answerRule(supplierCreateAction, start, 'supplier.isTaxpayer', 'tal-vez'),
    ).toThrow(RangeError);

    const cleared = clearFields(supplierCreateAction, answered, ['isTaxpayer', 'nonExistent']);
    expect(cleared.values['isTaxpayer']).toBeUndefined();
    expect(cleared.ruleAnswers['supplier.isTaxpayer']).toBeUndefined();
    expect(cleared.values['name']).toBe('Proveedor X');
  });

  it('builds section views with completeness and marks pending rule fields as missing', () => {
    const draft = createDraft(supplierCreateAction, {
      name: 'Proveedor X',
      status: 'active',
      email: 'ventas@x.com',
    }).draft;

    const view = buildDraftView(supplierCreateAction, draft);
    expect(view.actionId).toBe('suppliers.create');
    expect(view.sections).toHaveLength(3);

    const [general, fiscal, contacto] = view.sections;
    expect(general?.complete).toBe(true);
    expect(contacto?.complete).toBe(true);
    expect(fiscal?.complete).toBe(false);

    const taxpayerField = fiscal?.fields.find((f) => f.key === 'isTaxpayer');
    expect(taxpayerField?.missing).toBe(true);
    expect(taxpayerField?.required).toBe(true);
  });

  it('formats enum labels in Spanish and booleans cleanly via formatDraftFieldValue', () => {
    const draft = createDraft(supplierCreateAction, {
      name: 'Proveedor X',
      status: 'active',
      isTaxpayer: true,
      email: 'ventas@x.com',
    }).draft;

    const view = buildDraftView(supplierCreateAction, draft);
    const statusField = view.sections[0]?.fields.find((f) => f.key === 'status');
    const taxpayerField = view.sections[1]?.fields.find((f) => f.key === 'isTaxpayer');

    expect(statusField).toBeDefined();
    expect(taxpayerField).toBeDefined();
    if (statusField !== undefined && taxpayerField !== undefined) {
      expect(formatDraftFieldValue(statusField)).toBe('Activo');
      expect(formatDraftFieldValue(taxpayerField)).toBe('Sí');
    }
  });
});
