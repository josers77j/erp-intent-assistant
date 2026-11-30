import { assertActionAccess, type EngineContext } from '@erp-intent/core';
import {
  buildOrderLines,
  formatOrderDate,
  type CustomersStore,
  type ProductsStore,
} from '../catalog/index.js';
import type { DemoSalesOrder } from '../types.js';
import { salesDraftSchema } from './sales.schema.js';
import type { SalesStore } from './sales.store.js';

export class SalesService {
  private readonly store: SalesStore;
  private readonly customers: CustomersStore;
  private readonly products: ProductsStore;

  constructor(store: SalesStore, customers: CustomersStore, products: ProductsStore) {
    this.store = store;
    this.customers = customers;
    this.products = products;
  }

  list(): readonly DemoSalesOrder[] {
    return this.store.list();
  }

  create(ctx: EngineContext, input: unknown): DemoSalesOrder {
    assertActionAccess(ctx.tenant, ctx.user, 'sales.create');
    const parsed = salesDraftSchema.parse(input);
    const customer = this.customers.getById(parsed.customer);
    if (customer === undefined) {
      throw new RangeError(`Unknown customer "${parsed.customer}"`);
    }

    const { lines, total } = buildOrderLines(this.products, parsed.lines);
    const { id, code } = this.store.nextIdentifiers();
    const created: DemoSalesOrder = {
      id,
      code,
      customerId: customer.id,
      customerName: customer.name,
      date: formatOrderDate(ctx.now, ctx.zone),
      lines,
      total,
    };

    this.store.add(created);
    return created;
  }
}
