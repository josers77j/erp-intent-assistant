import { assertActionAccess, type EngineContext } from '@erp-intent/core';
import type { DemoSupplier } from '../types.js';
import { supplierDraftSchema } from './suppliers.schema.js';
import type { SuppliersStore } from './suppliers.store.js';

function optionalTrimmed(value: string | undefined): string | undefined {
  if (value === undefined) {
    return undefined;
  }
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

export class SuppliersService {
  private readonly store: SuppliersStore;

  constructor(store: SuppliersStore) {
    this.store = store;
  }

  list(): readonly DemoSupplier[] {
    return this.store.list();
  }

  create(ctx: EngineContext, input: unknown): DemoSupplier {
    assertActionAccess(ctx.tenant, ctx.user, 'suppliers.create');
    const parsed = supplierDraftSchema.parse(input);
    const nit = optionalTrimmed(parsed.nit);
    const nrc = optionalTrimmed(parsed.nrc);
    const economicActivity = optionalTrimmed(parsed.economicActivity);

    const created: DemoSupplier = {
      id: this.store.nextId(),
      name: parsed.name.trim(),
      status: parsed.status,
      isTaxpayer: parsed.isTaxpayer,
      ...(nit !== undefined ? { nit } : {}),
      ...(nrc !== undefined ? { nrc } : {}),
      ...(economicActivity !== undefined ? { economicActivity } : {}),
      email: parsed.email.trim().toLowerCase(),
      createdAt: ctx.now.toISOString(),
    };

    this.store.add(created);
    return created;
  }
}
