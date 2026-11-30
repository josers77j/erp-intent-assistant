import { ForbiddenError, PERMISSIONS, type EngineContext } from '@erp-intent/core';
import { describe, expect, it } from 'vitest';
import { SuppliersService, SuppliersStore } from './index.js';

const CTX: EngineContext = {
  tenant: { tenantId: 'demo', plan: 'PROMO_INCLUDED' },
  user: { userId: 'admin', permissions: PERMISSIONS },
  now: new Date('2026-11-27T18:00:00-06:00'),
  zone: 'America/El_Salvador',
};

describe('SuppliersService', () => {
  it('creates non-taxpayer and taxpayer suppliers and enforces fiscal fields for taxpayers', () => {
    const store = new SuppliersStore();
    const service = new SuppliersService(store);

    const simple = service.create(CTX, {
      name: 'Proveedor X',
      status: 'active',
      isTaxpayer: false,
      email: 'ventas@x.com',
    });
    expect(simple.id).toBe('supp-4');
    expect(simple.nit).toBeUndefined();

    expect(() =>
      service.create(CTX, {
        name: 'Proveedor Y',
        status: 'active',
        isTaxpayer: true,
        nit: '932932',
        email: 'y@demo.test',
      }),
    ).toThrow();

    const taxpayer = service.create(CTX, {
      name: 'Proveedor Z',
      status: 'active',
      isTaxpayer: true,
      nit: '932932',
      nrc: '8212',
      economicActivity: 'Comercio',
      email: 'z@demo.test',
    });
    expect(taxpayer.economicActivity).toBe('Comercio');
    expect(service.list()).toHaveLength(5);
  });

  it('rejects locked tenants with 403', () => {
    const store = new SuppliersStore();
    const service = new SuppliersService(store);

    expect(() =>
      service.create(
        { ...CTX, tenant: { tenantId: 'locked', plan: 'LOCKED' } },
        { name: 'X', status: 'active', isTaxpayer: false, email: 'x@x.com' },
      ),
    ).toThrow(ForbiddenError);
  });
});
