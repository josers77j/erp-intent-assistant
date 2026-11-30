import type { DemoSupplier } from '../types.js';

const INITIAL_SUPPLIERS: readonly DemoSupplier[] = [
  {
    id: 'supp-1',
    name: 'Ana Distribuciones',
    status: 'active',
    isTaxpayer: true,
    nit: '0614-120390-101-2',
    nrc: '214590-1',
    economicActivity: 'Venta al por mayor de insumos',
    email: 'ventas@anadist.demo',
    createdAt: '2026-01-15T10:00:00.000Z',
  },
  {
    id: 'supp-2',
    name: 'Importadora Pacífico',
    status: 'active',
    isTaxpayer: true,
    nit: '0614-280705-102-8',
    nrc: '198432-4',
    economicActivity: 'Importación de envases térmicos',
    email: 'contacto@pacifico.demo',
    createdAt: '2026-02-01T14:20:00.000Z',
  },
  {
    id: 'supp-3',
    name: 'Taller San José',
    status: 'inactive',
    isTaxpayer: false,
    email: 'taller@sanjose.demo',
    createdAt: '2026-03-18T16:45:00.000Z',
  },
];

export class SuppliersStore {
  private items: DemoSupplier[] = [...INITIAL_SUPPLIERS];
  private sequence = INITIAL_SUPPLIERS.length;

  list(): readonly DemoSupplier[] {
    return [...this.items];
  }

  getById(id: string): DemoSupplier | undefined {
    return this.items.find((item) => item.id === id);
  }

  nextId(): string {
    this.sequence += 1;
    return `supp-${this.sequence}`;
  }

  add(supplier: DemoSupplier): void {
    this.items.push(supplier);
  }

  reset(): void {
    this.items = [...INITIAL_SUPPLIERS];
    this.sequence = INITIAL_SUPPLIERS.length;
  }
}
