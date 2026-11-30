import {
  assertActionAccess,
  type Assumption,
  type DateRange,
  type EngineContext,
} from '@erp-intent/core';
import { roundMoney } from '../catalog/order-lines.js';
import type { SalesStore } from '../sales/sales.store.js';
import type { ReportColumn, TabularReport } from '../types.js';

const SALES_REPORT_COLUMNS: readonly ReportColumn[] = [
  { key: 'code', label: 'Código', format: 'text' },
  { key: 'customerName', label: 'Cliente', format: 'text' },
  { key: 'date', label: 'Fecha', format: 'date' },
  { key: 'total', label: 'Total', format: 'currency' },
];

export class ReportsService {
  private readonly salesStore: SalesStore;

  constructor(salesStore: SalesStore) {
    this.salesStore = salesStore;
  }

  salesReport(
    ctx: EngineContext,
    period: DateRange,
    assumptions: readonly Assumption[] = [],
  ): TabularReport {
    assertActionAccess(ctx.tenant, ctx.user, 'reports.view');

    const matching = this.salesStore
      .list()
      .filter((order) => order.date >= period.from && order.date <= period.to)
      .sort((a, b) => a.date.localeCompare(b.date));

    let totalAmount = 0;
    const rows = matching.map((order) => {
      totalAmount += order.total;
      return {
        code: order.code,
        customerName: order.customerName,
        date: order.date,
        total: order.total,
      };
    });

    return {
      id: 'reports.sales',
      title: 'Reporte de ventas',
      generatedAt: ctx.now.toISOString(),
      columns: SALES_REPORT_COLUMNS,
      rows,
      assumptions: [...assumptions],
      summary: {
        rowCount: rows.length,
        totalAmount: roundMoney(totalAmount),
      },
    };
  }
}

export function exportReportToJson(report: TabularReport): string {
  return JSON.stringify(
    {
      title: report.title,
      generatedAt: report.generatedAt,
      assumptions: report.assumptions,
      columns: report.columns,
      rows: report.rows,
      summary: report.summary,
    },
    null,
    2,
  );
}
