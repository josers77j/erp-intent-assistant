import type { MockActionRule, MockAmbiguityRule } from '@erp-intent/adapter-mock';

export const DEMO_ERP_MOCK_RULES: readonly MockActionRule[] = [
  {
    actionId: 'suppliers.create',
    triggers: [
      'crear proveedor',
      'crea proveedor',
      'nuevo proveedor',
      'registra proveedor',
      'registrar proveedor',
    ],
    nameField: { key: 'name', after: ['proveedor'] },
  },
  {
    actionId: 'users.create',
    triggers: [
      'crear el usuario',
      'crea el usuario',
      'crear usuario',
      'crea usuario',
      'nuevo usuario',
    ],
    nameField: { key: 'name', after: ['usuario'] },
  },
  {
    actionId: 'sales.create',
    triggers: [
      'crea una orden de venta',
      'crear una orden de venta',
      'orden de venta',
      'nueva orden de venta',
    ],
    entityField: { key: 'customer', after: ['para'] },
    linesField: { key: 'lines', after: ['con'] },
  },
  {
    actionId: 'purchases.create',
    triggers: [
      'crea una orden de compra',
      'crear una orden de compra',
      'orden de compra',
      'nueva orden de compra',
    ],
    entityField: { key: 'supplier', after: ['para'] },
    linesField: { key: 'lines', after: ['con'] },
  },
  {
    actionId: 'reports.sales',
    triggers: ['reporte de ventas', 'ventas de'],
  },
];

export const DEMO_ERP_AMBIGUITY_RULES: readonly MockAmbiguityRule[] = [
  {
    triggers: ['crea una orden', 'crear una orden', 'nueva orden'],
    candidateActionIds: ['sales.create', 'purchases.create'],
  },
];
