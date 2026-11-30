import { defineAction, type QuickValue } from '@erp-intent/core';
import { z } from 'zod';

export const supplierDraftSchema = z
  .object({
    name: z.string().min(1),
    status: z.enum(['active', 'inactive']),
    isTaxpayer: z.boolean(),
    nit: z.string().optional(),
    nrc: z.string().optional(),
    economicActivity: z.string().optional(),
    email: z.string().email(),
  })
  .superRefine((data, ctx) => {
    if (!data.isTaxpayer) {
      return;
    }
    const taxFields: readonly ('nit' | 'nrc' | 'economicActivity')[] = [
      'nit',
      'nrc',
      'economicActivity',
    ];
    for (const key of taxFields) {
      const value = data[key];
      if (value === undefined || value.trim().length === 0) {
        ctx.addIssue({
          code: 'custom',
          path: [key],
          message: 'Required for taxpayers',
        });
      }
    }
  });

export type SupplierDraft = z.infer<typeof supplierDraftSchema>;

export const suppliersCreateAction = defineAction<SupplierDraft>({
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
    {
      key: 'name',
      label: 'Nombre',
      section: 'general',
      type: 'string',
      required: true,
      example: 'Distribuidora Central',
    },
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
    {
      key: 'nit',
      label: 'NIT',
      section: 'fiscal',
      type: 'string',
      required: false,
      example: '0614-123456-101-2',
    },
    {
      key: 'nrc',
      label: 'NRC',
      section: 'fiscal',
      type: 'string',
      required: false,
      example: '123456-7',
    },
    {
      key: 'economicActivity',
      label: 'Actividad económica',
      section: 'fiscal',
      type: 'string',
      required: false,
      example: 'Comercio al por mayor',
    },
    {
      key: 'email',
      label: 'Correo',
      section: 'contacto',
      type: 'email',
      required: true,
      example: 'ventas@empresa.com',
    },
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
      requiredFieldsFor(answer: QuickValue): readonly ('nit' | 'nrc' | 'economicActivity')[] {
        return answer === true ? ['nit', 'nrc', 'economicActivity'] : [];
      },
    },
  ],
});
