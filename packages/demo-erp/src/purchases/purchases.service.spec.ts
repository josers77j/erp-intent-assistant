import { ForbiddenError, PERMISSIONS, type EngineContext } from '@erp-intent/core';
import { describe, expect, it } from 'vitest';
import { ProductsStore } from '../catalog/index.js';
import { SuppliersStore } from '../suppliers/suppliers.store.js';
import { PurchasesService, PurchasesStore } from './index.js';

const CTX: EngineContext = {
  tenant: { tenantId: 'demo', plan: 'PROMO_INCLUDED' },
  user: { userId: 'admin', permissions: PERMISSIONS },
  now: new Date('2026-11-27T18:00:00-06:00'),
  zone: 'America/El_Salvador',
};

describe('PurchasesService', () => {
  it('creates a purchase order for an existing supplier and products', () => {
    const service = new PurchasesService(
      new PurchasesStore(),
      new SuppliersStore(),
      new ProductsStore(),
    );

    const order = service.create(CTX, {
      supplier: 'supp-1',
      lines: [{ productId: 'prod-3', quantity: 4 }],
    });

    expect(order.code).toBe('OC-103');
    expect(order.supplierName).toBe('Ana Distribuciones');
    expect(order.total).toBe(24);
    expect(service.list()).toHaveLength(3);
  });

  it('rejects unknown supplier and missing permission', () => {
    const service = new PurchasesService(
      new PurchasesStore(),
      new SuppliersStore(),
      new ProductsStore(),
    );

    expect(() =>
      service.create(CTX, { supplier: 'supp-404', lines: [{ productId: 'prod-1', quantity: 1 }] }),
    ).toThrow(RangeError);

    expect(() =>
      service.create(
        { ...CTX, user: { userId: 'u2', permissions: ['assistant.access'] } },
        { supplier: 'supp-1', lines: [{ productId: 'prod-1', quantity: 1 }] },
      ),
    ).toThrow(ForbiddenError);
  });
});
