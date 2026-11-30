import type { MockActionRule, MockAmbiguityRule } from '@erp-intent/adapter-mock';
import {
  ActionRegistry,
  UnknownActionError,
  type ActionHandler,
  type EngineContext,
  type EntityKind,
  type EntityProvider,
  type EntityRecord,
  type FaqEntry,
} from '@erp-intent/core';
import { CustomersStore, ProductsStore } from './catalog/index.js';
import { DEMO_ERP_FAQS } from './faqs.js';
import { DEMO_ERP_AMBIGUITY_RULES, DEMO_ERP_MOCK_RULES } from './mock-rules.js';
import {
  PurchasesService,
  PurchasesStore,
  purchasesCreateAction,
} from './purchases/index.js';
import { ReportsService, reportsSalesAction, salesReportDraftSchema } from './reports/index.js';
import { SalesService, SalesStore, salesCreateAction } from './sales/index.js';
import {
  SuppliersService,
  SuppliersStore,
  suppliersCreateAction,
} from './suppliers/index.js';
import { UsersService, UsersStore, usersCreateAction } from './users/index.js';

const STATIC_ROLE_ENTITIES: readonly EntityRecord[] = [
  { id: 'cashier', kind: 'role', label: 'Caja' },
  { id: 'admin', kind: 'role', label: 'Administrador' },
  { id: 'seller', kind: 'role', label: 'Vendedor' },
];

export interface DemoErp {
  readonly stores: {
    readonly products: ProductsStore;
    readonly customers: CustomersStore;
    readonly users: UsersStore;
    readonly suppliers: SuppliersStore;
    readonly sales: SalesStore;
    readonly purchases: PurchasesStore;
  };
  readonly services: {
    readonly users: UsersService;
    readonly suppliers: SuppliersService;
    readonly sales: SalesService;
    readonly purchases: PurchasesService;
    readonly reports: ReportsService;
  };
  readonly registry: ActionRegistry;
  readonly entities: EntityProvider;
  readonly handler: ActionHandler;
  readonly mockRules: readonly MockActionRule[];
  readonly mockAmbiguityRules: readonly MockAmbiguityRule[];
  readonly faqs: readonly FaqEntry[];
  reset(): void;
}

export function createDemoErp(): DemoErp {
  const products = new ProductsStore();
  const customers = new CustomersStore();
  const usersStore = new UsersStore();
  const suppliersStore = new SuppliersStore();
  const salesStore = new SalesStore();
  const purchasesStore = new PurchasesStore();

  const users = new UsersService(usersStore);
  const suppliers = new SuppliersService(suppliersStore);
  const sales = new SalesService(salesStore, customers, products);
  const purchases = new PurchasesService(purchasesStore, suppliersStore, products);
  const reports = new ReportsService(salesStore);

  const registry = new ActionRegistry();
  registry.register(usersCreateAction);
  registry.register(suppliersCreateAction);
  registry.register(salesCreateAction);
  registry.register(purchasesCreateAction);
  registry.register(reportsSalesAction);

  const entities: EntityProvider = {
    list(kind: EntityKind): readonly EntityRecord[] {
      switch (kind) {
        case 'customer':
          return customers.list().map((customer) => ({
            id: customer.id,
            kind: 'customer',
            label: customer.name,
            detail: customer.email,
          }));
        case 'supplier':
          return suppliersStore.list().map((supplier) => ({
            id: supplier.id,
            kind: 'supplier',
            label: supplier.name,
            ...(supplier.nit !== undefined ? { detail: supplier.nit } : {}),
          }));
        case 'product':
          return products.list().map((product) => ({
            id: product.id,
            kind: 'product',
            label: product.name,
            code: product.code,
            detail: `$${product.unitPrice.toFixed(2)}`,
          }));
        case 'role':
          return STATIC_ROLE_ENTITIES;
      }
    },
  };

  const handler: ActionHandler = {
    run(actionId: string, values: Readonly<Record<string, unknown>>, ctx: EngineContext): unknown {
      switch (actionId) {
        case 'users.create':
          return users.create(ctx, values);
        case 'suppliers.create':
          return suppliers.create(ctx, values);
        case 'sales.create':
          return sales.create(ctx, values);
        case 'purchases.create':
          return purchases.create(ctx, values);
        case 'reports.sales': {
          const parsed = salesReportDraftSchema.parse(values);
          return reports.salesReport(ctx, parsed.period);
        }
        default:
          throw new UnknownActionError(actionId);
      }
    },
  };

  return {
    stores: {
      products,
      customers,
      users: usersStore,
      suppliers: suppliersStore,
      sales: salesStore,
      purchases: purchasesStore,
    },
    services: {
      users,
      suppliers,
      sales,
      purchases,
      reports,
    },
    registry,
    entities,
    handler,
    mockRules: DEMO_ERP_MOCK_RULES,
    mockAmbiguityRules: DEMO_ERP_AMBIGUITY_RULES,
    faqs: DEMO_ERP_FAQS,
    reset(): void {
      products.reset();
      customers.reset();
      usersStore.reset();
      suppliersStore.reset();
      salesStore.reset();
      purchasesStore.reset();
    },
  };
}
