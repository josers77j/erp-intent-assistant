import type { DemoCustomer } from '../types.js';

const INITIAL_CUSTOMERS: readonly DemoCustomer[] = [
  { id: 'cust-1', name: 'Ana Martínez', email: 'ana.martinez@cliente.demo' },
  { id: 'cust-2', name: 'Comercial El Sol', email: 'compras@elsol.demo' },
  { id: 'cust-3', name: 'Distribuidora Central', email: 'contacto@central.demo' },
];

export class CustomersStore {
  private items: DemoCustomer[] = [...INITIAL_CUSTOMERS];

  list(): readonly DemoCustomer[] {
    return [...this.items];
  }

  getById(id: string): DemoCustomer | undefined {
    return this.items.find((item) => item.id === id);
  }

  reset(): void {
    this.items = [...INITIAL_CUSTOMERS];
  }
}
