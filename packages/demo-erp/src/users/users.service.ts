import { assertActionAccess, type EngineContext } from '@erp-intent/core';
import type { DemoUser } from '../types.js';
import { userDraftSchema } from './users.schema.js';
import type { UsersStore } from './users.store.js';

export class UsersService {
  private readonly store: UsersStore;

  constructor(store: UsersStore) {
    this.store = store;
  }

  list(): readonly DemoUser[] {
    return this.store.list();
  }

  create(ctx: EngineContext, input: unknown): DemoUser {
    assertActionAccess(ctx.tenant, ctx.user, 'users.create');
    const parsed = userDraftSchema.parse(input);
    const created: DemoUser = {
      id: this.store.nextId(),
      name: parsed.name.trim(),
      email: parsed.email.trim().toLowerCase(),
      role: parsed.role,
      createdAt: ctx.now.toISOString(),
    };
    this.store.add(created);
    return created;
  }
}
