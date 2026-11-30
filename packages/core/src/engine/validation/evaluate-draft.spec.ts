import { describe, expect, it } from 'vitest';
import { supplierCreateAction } from '../../__fixtures__/actions.js';
import { messages } from '../../i18n/es.js';
import { evaluateDraft } from './index.js';

describe('evaluateDraft', () => {
  it('flags the pending conditional rule and omits its field from missingFields', () => {
    const evaluation = evaluateDraft(supplierCreateAction, {});

    expect(evaluation.pendingRule?.id).toBe('supplier.isTaxpayer');
    expect(evaluation.missingFields).toEqual(['name', 'status', 'email']);
    expect(evaluation.missingFields).not.toContain('isTaxpayer');
    expect(evaluation.isComplete).toBe(false);
  });

  it('adds conditional required fields when isTaxpayer is true and keeps schema field order', () => {
    const evaluation = evaluateDraft(supplierCreateAction, {
      name: 'Proveedor X',
      status: 'active',
      email: 'ventas@x.com',
      isTaxpayer: true,
      nit: '932932',
      nrc: '8212',
    });

    expect(evaluation.pendingRule).toBeNull();
    expect(evaluation.requiredFields).toEqual([
      'name',
      'status',
      'isTaxpayer',
      'nit',
      'nrc',
      'economicActivity',
      'email',
    ]);
    expect(evaluation.missingFields).toEqual(['economicActivity']);
    expect(evaluation.isComplete).toBe(false);
  });

  it('completes cleanly when isTaxpayer is false and minimum fields are valid', () => {
    const evaluation = evaluateDraft(supplierCreateAction, {
      name: 'Proveedor X',
      status: 'active',
      email: 'ventas@x.com',
      isTaxpayer: false,
    });

    expect(evaluation.pendingRule).toBeNull();
    expect(evaluation.missingFields).toEqual([]);
    expect(evaluation.invalidFields).toEqual([]);
    expect(evaluation.isComplete).toBe(true);
  });

  it('reports Spanish format errors only for non-missing invalid fields', () => {
    const invalidEmailEval = evaluateDraft(supplierCreateAction, {
      name: 'Proveedor X',
      status: 'active',
      email: 'ventas@',
      isTaxpayer: false,
    });

    expect(invalidEmailEval.missingFields).toEqual([]);
    expect(invalidEmailEval.invalidFields).toEqual([
      {
        field: 'email',
        message: messages.validationInvalidEmail,
        example: 'nombre@empresa.com',
      },
    ]);
    expect(invalidEmailEval.isComplete).toBe(false);

    const invalidEnumEval = evaluateDraft(supplierCreateAction, {
      name: 'Proveedor X',
      status: 'desconocido',
      email: 'ventas@x.com',
      isTaxpayer: false,
    });
    expect(invalidEnumEval.invalidFields).toEqual([
      {
        field: 'status',
        message: messages.validationInvalidEnum,
        example: 'Activo, Inactivo',
      },
    ]);
    expect(invalidEnumEval.isComplete).toBe(false);

    const missingEmailEval = evaluateDraft(supplierCreateAction, {
      name: 'Proveedor X',
      status: 'active',
      isTaxpayer: false,
    });
    expect(missingEmailEval.missingFields).toEqual(['email']);
    expect(missingEmailEval.invalidFields).toEqual([]);
  });
});
