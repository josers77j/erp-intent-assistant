import { z } from 'zod';
import type { EntityRecord } from '../engine/disambiguation/resolve-entity.js';
import { defineAction } from '../schema/define-action.js';
import type { QuickValue } from '../schema/types.js';

export const supplierDraftSchema = z.object({
  name: z.string().min(1),
  status: z.enum(['active', 'inactive']),
  isTaxpayer: z.boolean(),
  nit: z.string().optional(),
  nrc: z.string().optional(),
  economicActivity: z.string().optional(),
  email: z.string().email(),
});

export type SupplierDraft = z.infer<typeof supplierDraftSchema>;

export const supplierCreateAction = defineAction<SupplierDraft>({
  id: 'suppliers.create',
  module: 'suppliers',
  kind: 'mutation',
  requiredPermission: 'suppliers.create',
  description: 'Crear un nuevo proveedor en el catálogo.',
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
  draftSchema: supplierDraftSchema,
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
      requiredFieldsFor(answer: QuickValue) {
        return answer === true ? ['nit', 'nrc', 'economicActivity'] : [];
      },
    },
  ],
});

export const salesDraftSchema = z.object({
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

export type SalesDraft = z.infer<typeof salesDraftSchema>;

export const salesCreateAction = defineAction<SalesDraft>({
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
  draftSchema: salesDraftSchema,
});

export const salesReportSchema = z.object({
  period: z.object({
    from: z.string().min(1),
    to: z.string().min(1),
  }),
});

export type SalesReportDraft = z.infer<typeof salesReportSchema>;

export const salesReportAction = defineAction<SalesReportDraft>({
  id: 'reports.sales',
  module: 'reports',
  kind: 'query',
  requiredPermission: 'reports.view',
  description: 'Consultar el reporte de ventas por período.',
  examples: ['necesito el reporte de ventas de mayo'],
  sections: [{ id: 'filters', label: 'Filtros' }],
  fields: [
    { key: 'period', label: 'Período', section: 'filters', type: 'dateRange', required: true },
  ],
  draftSchema: salesReportSchema,
});

export const purchaseDraftSchema = z.object({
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

export type PurchaseDraft = z.infer<typeof purchaseDraftSchema>;

export const purchaseCreateAction = defineAction<PurchaseDraft>({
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
  draftSchema: purchaseDraftSchema,
});

export const TEST_ENTITY_RECORDS: readonly EntityRecord[] = [
  { id: 'prod-1', kind: 'product', label: 'Termo acero 1L', code: 'TER-001' },
  { id: 'prod-2', kind: 'product', label: 'Filtro de agua 5L', code: 'FIL-001' },
  { id: 'prod-3', kind: 'product', label: 'Filtro de café reutilizable', code: 'FIL-002' },
  { id: 'cust-1', kind: 'customer', label: 'Ana Martínez' },
  { id: 'supp-1', kind: 'supplier', label: 'Ana Distribuciones' },
];
