import { ForbiddenError, PERMISSIONS, type Assumption, type EngineContext } from '@erp-intent/core';
import { describe, expect, it } from 'vitest';
import { SalesStore } from '../sales/sales.store.js';
import { ReportsService, exportReportToJson } from './index.js';

const CTX: EngineContext = {
  tenant: { tenantId: 'demo', plan: 'PROMO_INCLUDED' },
  user: { userId: 'admin', permissions: PERMISSIONS },
  now: new Date('2026-11-27T18:00:00-06:00'),
  zone: 'America/El_Salvador',
};

describe('ReportsService', () => {
  it('filters sales orders by May 2026 and exports TabularReport to JSON with assumptions', () => {
    const service = new ReportsService(new SalesStore());
    const assumptions: readonly Assumption[] = [
      { key: 'year', label: 'Año', value: '2026', display: '2026', editable: true },
      { key: 'from', label: 'Desde', value: '2026-05-01', display: '01/05/2026', editable: true },
      { key: 'to', label: 'Hasta', value: '2026-05-31', display: '31/05/2026', editable: true },
    ];

    const report = service.salesReport(
      CTX,
      { from: '2026-05-01', to: '2026-05-31' },
      assumptions,
    );

    expect(report.summary).toEqual({ rowCount: 2, totalAmount: 106.5 });
    expect(report.rows.map((row) => row['code'])).toEqual(['OV-101', 'OV-102']);
    expect(report.assumptions).toHaveLength(3);

    const parsedJson = JSON.parse(exportReportToJson(report)) as {
      title: string;
      assumptions: unknown[];
      rows: unknown[];
      summary: { rowCount: number; totalAmount: number };
    };
    expect(parsedJson.title).toBe('Reporte de ventas');
    expect(parsedJson.assumptions).toHaveLength(3);
    expect(parsedJson.rows).toHaveLength(2);
    expect(parsedJson.summary).toEqual({ rowCount: 2, totalAmount: 106.5 });
  });

  it('returns empty rows for periods with no sales and enforces reports.view (403)', () => {
    const service = new ReportsService(new SalesStore());

    const emptyReport = service.salesReport(CTX, { from: '2025-01-01', to: '2025-01-31' });
    expect(emptyReport.summary).toEqual({ rowCount: 0, totalAmount: 0 });
    expect(emptyReport.rows).toEqual([]);

    expect(() =>
      service.salesReport(
        { ...CTX, user: { userId: 'u2', permissions: ['assistant.access', 'sales.create'] } },
        { from: '2026-05-01', to: '2026-05-31' },
      ),
    ).toThrow(ForbiddenError);
  });
});
