import { defineAction } from '@erp-intent/core';
import { z } from 'zod';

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

export const purchasesCreateAction = defineAction<PurchaseDraft>({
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
