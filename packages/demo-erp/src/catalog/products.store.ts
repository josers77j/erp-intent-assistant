import type { DemoProduct } from '../types.js';

const INITIAL_PRODUCTS: readonly DemoProduct[] = [
  { id: 'prod-1', code: 'TER-001', name: 'Termo acero 1L', unitPrice: 14, stock: 25 },
  { id: 'prod-2', code: 'FIL-001', name: 'Filtro de agua 5L', unitPrice: 18.5, stock: 15 },
  { id: 'prod-3', code: 'FIL-002', name: 'Filtro de café reutilizable', unitPrice: 6, stock: 40 },
  { id: 'prod-4', code: 'BOT-001', name: 'Botella térmica 750ml', unitPrice: 12, stock: 30 },
];

export class ProductsStore {
  private items: DemoProduct[] = [...INITIAL_PRODUCTS];

  list(): readonly DemoProduct[] {
    return [...this.items];
  }

  getById(id: string): DemoProduct | undefined {
    return this.items.find((item) => item.id === id);
  }

  reset(): void {
    this.items = [...INITIAL_PRODUCTS];
  }
}
