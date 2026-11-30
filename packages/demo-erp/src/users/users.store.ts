import type { DemoUser } from '../types.js';

const INITIAL_USERS: readonly DemoUser[] = [
  {
    id: 'usr-1',
    name: 'Ana Morales',
    email: 'ana.morales@demo.test',
    role: 'admin',
    createdAt: '2026-01-10T08:00:00.000Z',
  },
  {
    id: 'usr-2',
    name: 'Luis Pérez',
    email: 'luis.perez@demo.test',
    role: 'cashier',
    createdAt: '2026-02-14T09:30:00.000Z',
  },
  {
    id: 'usr-3',
    name: 'María Gómez',
    email: 'maria.gomez@demo.test',
    role: 'seller',
    createdAt: '2026-03-05T11:15:00.000Z',
  },
];

export class UsersStore {
  private items: DemoUser[] = [...INITIAL_USERS];
  private sequence = INITIAL_USERS.length;

  list(): readonly DemoUser[] {
    return [...this.items];
  }

  nextId(): string {
    this.sequence += 1;
    return `usr-${this.sequence}`;
  }

  add(user: DemoUser): void {
    this.items.push(user);
  }

  reset(): void {
    this.items = [...INITIAL_USERS];
    this.sequence = INITIAL_USERS.length;
  }
}
