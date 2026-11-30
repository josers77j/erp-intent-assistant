import type { DemoSalesOrder } from '../types.js';

const INITIAL_SALES_ORDERS: readonly DemoSalesOrder[] = [
  {
    id: 'so-1',
    code: 'OV-101',
    customerId: 'cust-1',
    customerName: 'Ana Martínez',
    date: '2026-05-08',
    lines: [
      {
        productId: 'prod-1',
        productName: 'Termo acero 1L',
        code: 'TER-001',
        quantity: 2,
        unitPrice: 14,
        subtotal: 28,
      },
      {
        productId: 'prod-2',
        productName: 'Filtro de agua 5L',
        code: 'FIL-001',
        quantity: 1,
        unitPrice: 18.5,
        subtotal: 18.5,
      },
    ],
    total: 46.5,
  },
  {
    id: 'so-2',
    code: 'OV-102',
    customerId: 'cust-2',
    customerName: 'Comercial El Sol',
    date: '2026-05-21',
    lines: [
      {
        productId: 'prod-4',
        productName: 'Botella térmica 750ml',
        code: 'BOT-001',
        quantity: 5,
        unitPrice: 12,
        subtotal: 60,
      },
    ],
    total: 60,
  },
  {
    id: 'so-3',
    code: 'OV-103',
    customerId: 'cust-3',
    customerName: 'Distribuidora Central',
    date: '2026-10-14',
    lines: [
      {
        productId: 'prod-3',
        productName: 'Filtro de café reutilizable',
        code: 'FIL-002',
        quantity: 3,
        unitPrice: 6,
        subtotal: 18,
      },
    ],
    total: 18,
  },
  {
    id: 'so-4',
    code: 'OV-104',
    customerId: 'cust-1',
    customerName: 'Ana Martínez',
    date: '2026-11-18',
    lines: [
      {
        productId: 'prod-1',
        productName: 'Termo acero 1L',
        code: 'TER-001',
        quantity: 1,
        unitPrice: 14,
        subtotal: 14,
      },
    ],
    total: 14,
  },
];

export class SalesStore {
  private items: DemoSalesOrder[] = [...INITIAL_SALES_ORDERS];
  private sequence = INITIAL_SALES_ORDERS.length;

  list(): readonly DemoSalesOrder[] {
    return [...this.items];
  }

  nextIdentifiers(): { readonly id: string; readonly code: string } {
    this.sequence += 1;
    return {
      id: `so-${this.sequence}`,
      code: `OV-${100 + this.sequence}`,
    };
  }

  add(order: DemoSalesOrder): void {
    this.items.push(order);
  }

  reset(): void {
    this.items = [...INITIAL_SALES_ORDERS];
    this.sequence = INITIAL_SALES_ORDERS.length;
  }
}
