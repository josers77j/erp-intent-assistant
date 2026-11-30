import type { MockActionRule, MockAmbiguityRule } from '@erp-intent/adapter-mock';

const CREATE_VERBS: readonly string[] = [
  'crear',
  'crea',
  'generar',
  'genera',
  'registrar',
  'registra',
  'agregar',
  'agrega',
  'guardar',
  'guarda',
  'nuevo',
  'nueva',
  'hacer',
  'haz',
  'alta',
  'anadir',
  'incorporar',
  'quiero',
  'necesito',
  'dame',
];

const REPORT_VERBS: readonly string[] = [
  'ver',
  'consultar',
  'consulta',
  'mostrar',
  'muestra',
  'sacar',
  'saca',
  'generar',
  'genera',
  'crear',
  'crea',
  'quiero',
  'necesito',
  'dame',
  'obtener',
  'listar',
  'lista',
];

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
    actionVerbs: CREATE_VERBS,
    resourceKeywords: ['proveedor', 'proveedores', 'suplidor', 'suplidores'],
    nameField: { key: 'name', after: ['proveedor', 'suplidor'] },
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
    actionVerbs: CREATE_VERBS,
    resourceKeywords: ['usuario', 'usuarios'],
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
    actionVerbs: CREATE_VERBS,
    resourceKeywords: ['venta', 'ventas'],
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
    actionVerbs: CREATE_VERBS,
    resourceKeywords: ['compra', 'compras'],
    entityField: { key: 'supplier', after: ['para'] },
    linesField: { key: 'lines', after: ['con'] },
  },
  {
    actionId: 'reports.sales',
    triggers: ['reporte de ventas', 'ventas de'],
    standaloneResources: ['reporte', 'reportes', 'informe', 'informes'],
    actionVerbs: REPORT_VERBS,
    resourceKeywords: ['reporte', 'reportes', 'informe', 'informes'],
  },
];

export const DEMO_ERP_AMBIGUITY_RULES: readonly MockAmbiguityRule[] = [
  {
    triggers: ['crea una orden', 'crear una orden', 'nueva orden'],
    actionVerbs: CREATE_VERBS,
    resourceKeywords: ['orden', 'ordenes'],
    candidateActionIds: ['sales.create', 'purchases.create'],
  },
];
