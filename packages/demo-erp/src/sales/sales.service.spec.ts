import { ForbiddenError, PERMISSIONS, type EngineContext } from '@erp-intent/core';
import { describe, expect, it } from 'vitest';
import { CustomersStore, ProductsStore } from '../catalog/index.js';
import { SalesService, SalesStore } from './index.js';

const CTX: EngineContext = {
  tenant: { tenantId: 'demo', plan: 'PROMO_INCLUDED' },
  user: { userId: 'admin', permissions: PERMISSIONS },
  now: new Date('2026-11-27T18:00:00-06:00'),
  zone: 'America/El_Salvador',
};

describe('SalesService', () => {
  it('computes line subtotals and rounded order total when creating a sales order', () => {
    const store = new SalesStore();
    const service = new SalesService(store, new CustomersStore(), new ProductsStore());

    const order = service.create(CTX, {
      customer: 'cust-1',
      lines: [
        { productId: 'prod-1', quantity: 2 },
        { productId: 'prod-2', quantity: 1 },
      ],
    });

    expect(order.code).toBe('OV-105');
    expect(order.customerName).toBe('Ana Martínez');
    expect(order.date).toBe('2026-11-27');
    expect(order.total).toBe(46.5);
    expect(service.list()).toHaveLength(5);
  });

  it('throws RangeError for unknown customer or product and 403 when unauthorized', () => {
    const service = new SalesService(new SalesStore(), new CustomersStore(), new ProductsStore());

    expect(() =>
      service.create(CTX, { customer: 'cust-999', lines: [{ productId: 'prod-1', quantity: 1 }] }),
    ).toThrow(RangeError);

    expect(() =>
      service.create(CTX, { customer: 'cust-1', lines: [{ productId: 'prod-999', quantity: 1 }] }),
    ).toThrow(RangeError);

    expect(() =>
      service.create(
        { ...CTX, user: { userId: 'u2', permissions: ['assistant.access'] } },
        { customer: 'cust-1', lines: [{ productId: 'prod-1', quantity: 1 }] },
      ),
    ).toThrow(ForbiddenError);
  });
});
