import { defineAction } from '@erp-intent/core';
import { z } from 'zod';

export const salesReportDraftSchema = z.object({
  period: z.object({
    from: z.string().min(1),
    to: z.string().min(1),
  }),
});

export type SalesReportDraft = z.infer<typeof salesReportDraftSchema>;

export const reportsSalesAction = defineAction<SalesReportDraft>({
  id: 'reports.sales',
  module: 'reports',
  kind: 'query',
  requiredPermission: 'reports.view',
  description: 'Consultar el reporte de ventas por período.',
  examples: ['necesito el reporte de ventas de mayo'],
  sections: [{ id: 'filters', label: 'Filtros' }],
  fields: [
    {
      key: 'period',
      label: 'Período',
      section: 'filters',
      type: 'dateRange',
      required: true,
      example: 'mayo 2026 o del 01/05/2026 al 31/05/2026',
    },
  ],
  draftSchema: salesReportDraftSchema,
});
