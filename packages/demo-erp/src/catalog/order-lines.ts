import type { OrderLine } from '../types.js';
import type { ProductsStore } from './products.store.js';

export interface RawOrderLineInput {
  readonly productId: string;
  readonly quantity: number;
}

export function roundMoney(value: number): number {
  return Math.round(value * 100) / 100;
}

export function formatOrderDate(now: Date, zone?: string): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: zone ?? 'America/El_Salvador',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
}

export function buildOrderLines(
  products: ProductsStore,
  rawLines: readonly RawOrderLineInput[],
): { readonly lines: readonly OrderLine[]; readonly total: number } {
  const lines: OrderLine[] = [];
  let sum = 0;

  for (const item of rawLines) {
    const product = products.getById(item.productId);
    if (product === undefined) {
      throw new RangeError(`Unknown product "${item.productId}"`);
    }
    const subtotal = roundMoney(product.unitPrice * item.quantity);
    sum += subtotal;
    lines.push({
      productId: product.id,
      productName: product.name,
      code: product.code,
      quantity: item.quantity,
      unitPrice: product.unitPrice,
      subtotal,
    });
  }

  return { lines, total: roundMoney(sum) };
}
