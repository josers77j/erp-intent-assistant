import type { TabularReport } from '@erp-intent/demo-erp';
import ExcelJS from 'exceljs';
import type { ExportedReportFile } from './types.js';

function sanitizeFilename(title: string): string {
  const slug = title
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return slug.length > 0 ? slug : 'reporte';
}

export async function exportReportToXlsx(report: TabularReport): Promise<ExportedReportFile> {
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet('Reporte');

  sheet.addRow([report.title]);
  sheet.getRow(1).font = { bold: true, size: 13 };
  sheet.addRow([`Generado: ${report.generatedAt}`]);

  for (const assumption of report.assumptions) {
    sheet.addRow([`${assumption.label}:`, assumption.display]);
  }
  sheet.addRow([]);

  const headerRow = sheet.addRow(report.columns.map((column) => column.label));
  headerRow.font = { bold: true };

  for (const row of report.rows) {
    sheet.addRow(report.columns.map((column) => row[column.key] ?? ''));
  }

  sheet.addRow([]);
  sheet.addRow([
    'Total registros',
    report.summary.rowCount,
    'Monto total',
    report.summary.totalAmount,
  ]);

  const buffer = await workbook.xlsx.writeBuffer();
  return {
    format: 'xlsx',
    filename: `${sanitizeFilename(report.title)}.xlsx`,
    mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    content: new Uint8Array(buffer),
  };
}
