import { assertActionAccess, type EngineContext } from '@erp-intent/core';
import { buildOrderLines, formatOrderDate, type ProductsStore } from '../catalog/index.js';
import type { SuppliersStore } from '../suppliers/suppliers.store.js';
import type { DemoPurchaseOrder } from '../types.js';
import { purchaseDraftSchema } from './purchases.schema.js';
import type { PurchasesStore } from './purchases.store.js';

export class PurchasesService {
  private readonly store: PurchasesStore;
  private readonly suppliers: SuppliersStore;
  private readonly products: ProductsStore;

  constructor(store: PurchasesStore, suppliers: SuppliersStore, products: ProductsStore) {
    this.store = store;
    this.suppliers = suppliers;
    this.products = products;
  }

  list(): readonly DemoPurchaseOrder[] {
    return this.store.list();
  }

  create(ctx: EngineContext, input: unknown): DemoPurchaseOrder {
    assertActionAccess(ctx.tenant, ctx.user, 'purchases.create');
    const parsed = purchaseDraftSchema.parse(input);
    const supplier = this.suppliers.getById(parsed.supplier);
    if (supplier === undefined) {
      throw new RangeError(`Unknown supplier "${parsed.supplier}"`);
    }

    const { lines, total } = buildOrderLines(this.products, parsed.lines);
    const { id, code } = this.store.nextIdentifiers();
    const created: DemoPurchaseOrder = {
      id,
      code,
      supplierId: supplier.id,
      supplierName: supplier.name,
      date: formatOrderDate(ctx.now, ctx.zone),
      lines,
      total,
    };

    this.store.add(created);
    return created;
  }
}
