import { defineAction } from '@erp-intent/core';
import { z } from 'zod';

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
