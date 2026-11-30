import { ForbiddenError, PERMISSIONS, type EngineContext } from '@erp-intent/core';
import { describe, expect, it } from 'vitest';
import { UsersService, UsersStore } from './index.js';

const CTX: EngineContext = {
  tenant: { tenantId: 'demo', plan: 'PROMO_INCLUDED' },
  user: { userId: 'admin', permissions: PERMISSIONS },
  now: new Date('2026-11-27T18:00:00-06:00'),
  zone: 'America/El_Salvador',
};

describe('UsersService', () => {
  it('lists seeded users and creates a new user', () => {
    const store = new UsersStore();
    const service = new UsersService(store);

    expect(service.list()).toHaveLength(3);

    const created = service.create(CTX, {
      name: 'Carlos López',
      email: 'CARLOS@DEMO.TEST',
      role: 'cashier',
    });

    expect(created).toMatchObject({
      id: 'usr-4',
      name: 'Carlos López',
      email: 'carlos@demo.test',
      role: 'cashier',
    });
    expect(service.list()).toHaveLength(4);
  });

  it('rejects creation with 403 ForbiddenError when permission is missing', () => {
    const store = new UsersStore();
    const service = new UsersService(store);

    expect(() =>
      service.create(
        { ...CTX, user: { userId: 'u2', permissions: ['assistant.access', 'reports.view'] } },
        { name: 'Carlos', email: 'carlos@demo.test', role: 'cashier' },
      ),
    ).toThrow(ForbiddenError);
    expect(service.list()).toHaveLength(3);
  });
});
