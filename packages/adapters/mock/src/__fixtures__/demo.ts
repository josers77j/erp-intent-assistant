import {
  ActionRegistry,
  defineAction,
  type EntityRecord,
  type QuickValue,
} from '@erp-intent/core';
import { z } from 'zod';
import type { MockActionRule, MockAmbiguityRule } from '../rules.js';

const userSchema = z.object({
  name: z.string().min(1),
  email: z.string().email(),
  role: z.enum(['cashier', 'admin', 'seller']),
});

const supplierSchema = z.object({
  name: z.string().min(1),
  status: z.enum(['active', 'inactive']),
  isTaxpayer: z.boolean(),
  nit: z.string().optional(),
  nrc: z.string().optional(),
  economicActivity: z.string().optional(),
  email: z.string().email(),
});

const salesSchema = z.object({
  customer: z.string().min(1),
  lines: z
    .array(
      z.object({
        productId: z.string().min(1),
        quantity: z.number().int().positive(),
      }),
    )
    .min(1),
});

const purchaseSchema = z.object({
  supplier: z.string().min(1),
  lines: z
    .array(
      z.object({
        productId: z.string().min(1),
        quantity: z.number().int().positive(),
      }),
    )
    .min(1),
});

const reportSchema = z.object({
  period: z.object({
    from: z.string().min(1),
    to: z.string().min(1),
  }),
});

export function createDemoRegistry(): ActionRegistry {
  const registry = new ActionRegistry();

  registry.register(
    defineAction({
      id: 'users.create',
      module: 'users',
      kind: 'mutation',
      requiredPermission: 'users.create',
      description: 'Crear un nuevo usuario.',
      examples: ['crea el usuario Carlos López correo carlos@demo.test rol caja'],
      sections: [{ id: 'general', label: 'General' }],
      fields: [
        { key: 'name', label: 'Nombre', section: 'general', type: 'string', required: true },
        { key: 'email', label: 'Correo', section: 'general', type: 'email', required: true },
        {
          key: 'role',
          label: 'Rol',
          section: 'general',
          type: 'enum',
          required: true,
          enumValues: [
            { value: 'cashier', label: 'Caja' },
            { value: 'admin', label: 'Administrador' },
            { value: 'seller', label: 'Vendedor' },
          ],
        },
      ],
      draftSchema: userSchema,
    }),
  );

  registry.register(
    defineAction({
      id: 'suppliers.create',
      module: 'suppliers',
      kind: 'mutation',
      requiredPermission: 'suppliers.create',
      description: 'Crear un nuevo proveedor.',
      examples: ['crear proveedor X, NIT 932932, NRC 8212, correo ventas@x.com, activo'],
      sections: [
        { id: 'general', label: 'General' },
        { id: 'fiscal', label: 'Fiscal' },
        { id: 'contacto', label: 'Contacto' },
      ],
      fields: [
        { key: 'name', label: 'Nombre', section: 'general', type: 'string', required: true },
        {
          key: 'status',
          label: 'Estado',
          section: 'general',
          type: 'enum',
          required: true,
          enumValues: [
            { value: 'active', label: 'Activo' },
            { value: 'inactive', label: 'Inactivo' },
          ],
        },
        {
          key: 'isTaxpayer',
          label: '¿Es contribuyente?',
          section: 'fiscal',
          type: 'boolean',
          required: true,
        },
        { key: 'nit', label: 'NIT', section: 'fiscal', type: 'string', required: false },
        { key: 'nrc', label: 'NRC', section: 'fiscal', type: 'string', required: false },
        {
          key: 'economicActivity',
          label: 'Actividad económica',
          section: 'fiscal',
          type: 'string',
          required: false,
        },
        { key: 'email', label: 'Correo', section: 'contacto', type: 'email', required: true },
      ],
      draftSchema: supplierSchema,
      conditionalRules: [
        {
          id: 'supplier.isTaxpayer',
          question: '¿Es contribuyente?',
          field: 'isTaxpayer',
          options: [
            { value: true, label: 'Sí' },
            { value: false, label: 'No' },
          ],
          isPending(draft) {
            return draft.isTaxpayer === undefined;
          },
          requiredFieldsFor(
            answer: QuickValue,
          ): readonly ('nit' | 'nrc' | 'economicActivity')[] {
            return answer === true ? ['nit', 'nrc', 'economicActivity'] : [];
          },
        },
      ],
    }),
  );

  registry.register(
    defineAction({
      id: 'sales.create',
      module: 'sales',
      kind: 'mutation',
      requiredPermission: 'sales.create',
      description: 'Crear una orden de venta.',
      examples: ['crea una orden de venta para Ana con 2 termos y 1 filtro'],
      sections: [
        { id: 'cliente', label: 'Cliente' },
        { id: 'detalle', label: 'Productos' },
      ],
      fields: [
        {
          key: 'customer',
          label: 'Cliente',
          section: 'cliente',
          type: 'entityRef',
          entity: 'customer',
          required: true,
        },
        {
          key: 'lines',
          label: 'Líneas de venta',
          section: 'detalle',
          type: 'lineItems',
          entity: 'product',
          required: true,
        },
      ],
      draftSchema: salesSchema,
    }),
  );

  registry.register(
    defineAction({
      id: 'purchases.create',
      module: 'purchases',
      kind: 'mutation',
      requiredPermission: 'purchases.create',
      description: 'Crear una orden de compra.',
      examples: ['crea una orden de compra para Ana con 2 termos'],
      sections: [
        { id: 'proveedor', label: 'Proveedor' },
        { id: 'detalle', label: 'Productos' },
      ],
      fields: [
        {
          key: 'supplier',
          label: 'Proveedor',
          section: 'proveedor',
          type: 'entityRef',
          entity: 'supplier',
          required: true,
        },
        {
          key: 'lines',
          label: 'Líneas de compra',
          section: 'detalle',
          type: 'lineItems',
          entity: 'product',
          required: true,
        },
      ],
      draftSchema: purchaseSchema,
    }),
  );

  registry.register(
    defineAction({
      id: 'reports.sales',
      module: 'reports',
      kind: 'query',
      requiredPermission: 'reports.view',
      description: 'Consultar el reporte de ventas.',
      examples: ['necesito el reporte de ventas de mayo'],
      sections: [{ id: 'filters', label: 'Filtros' }],
      fields: [
        { key: 'period', label: 'Período', section: 'filters', type: 'dateRange', required: true },
      ],
      draftSchema: reportSchema,
    }),
  );

  return registry;
}

export const DEMO_MOCK_RULES: readonly MockActionRule[] = [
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

export const DEMO_AMBIGUITY_RULES: readonly MockAmbiguityRule[] = [
  {
    triggers: ['crea una orden', 'crear una orden', 'nueva orden'],
    candidateActionIds: ['sales.create', 'purchases.create'],
  },
];

export const DEMO_ENTITIES: readonly EntityRecord[] = [
  { id: 'prod-1', kind: 'product', label: 'Termo acero 1L', code: 'TER-001' },
  { id: 'prod-2', kind: 'product', label: 'Filtro de agua 5L', code: 'FIL-001' },
  { id: 'prod-3', kind: 'product', label: 'Filtro de café reutilizable', code: 'FIL-002' },
  { id: 'cust-1', kind: 'customer', label: 'Ana Martínez' },
  { id: 'supp-1', kind: 'supplier', label: 'Ana Distribuciones' },
];
