import type { DemoPurchaseOrder } from '../types.js';

const INITIAL_PURCHASE_ORDERS: readonly DemoPurchaseOrder[] = [
  {
    id: 'po-1',
    code: 'OC-101',
    supplierId: 'supp-1',
    supplierName: 'Ana Distribuciones',
    date: '2026-04-12',
    lines: [
      {
        productId: 'prod-2',
        productName: 'Filtro de agua 5L',
        code: 'FIL-001',
        quantity: 10,
        unitPrice: 18.5,
        subtotal: 185,
      },
    ],
    total: 185,
  },
  {
    id: 'po-2',
    code: 'OC-102',
    supplierId: 'supp-2',
    supplierName: 'Importadora Pacífico',
    date: '2026-09-03',
    lines: [
      {
        productId: 'prod-1',
        productName: 'Termo acero 1L',
        code: 'TER-001',
        quantity: 15,
        unitPrice: 14,
        subtotal: 210,
      },
    ],
    total: 210,
  },
];

export class PurchasesStore {
  private items: DemoPurchaseOrder[] = [...INITIAL_PURCHASE_ORDERS];
  private sequence = INITIAL_PURCHASE_ORDERS.length;

  list(): readonly DemoPurchaseOrder[] {
    return [...this.items];
  }

  nextIdentifiers(): { readonly id: string; readonly code: string } {
    this.sequence += 1;
    return {
      id: `po-${this.sequence}`,
      code: `OC-${100 + this.sequence}`,
    };
  }

  add(order: DemoPurchaseOrder): void {
    this.items.push(order);
  }

  reset(): void {
    this.items = [...INITIAL_PURCHASE_ORDERS];
    this.sequence = INITIAL_PURCHASE_ORDERS.length;
  }
}
