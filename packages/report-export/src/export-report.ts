import { exportReportToJson, type TabularReport } from '@erp-intent/demo-erp';
import { exportReportToPdf } from './pdf-exporter.js';
import type { ExportedReportFile, ReportExportFormat } from './types.js';
import { exportReportToXlsx } from './xlsx-exporter.js';

function buildJsonFilename(title: string): string {
  const slug = title
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return `${slug.length > 0 ? slug : 'reporte'}.json`;
}

export async function exportReportFile(
  report: TabularReport,
  format: ReportExportFormat,
): Promise<ExportedReportFile> {
  switch (format) {
    case 'xlsx':
      return exportReportToXlsx(report);
    case 'pdf':
      return exportReportToPdf(report);
    case 'json':
      return {
        format: 'json',
        filename: buildJsonFilename(report.title),
        mimeType: 'application/json;charset=utf-8',
        content: exportReportToJson(report),
      };
  }
}

export async function exportReportFiles(
  report: TabularReport,
  formats: readonly ReportExportFormat[],
): Promise<readonly ExportedReportFile[]> {
  const uniqueFormats = [...new Set(formats)];
  const files: ExportedReportFile[] = [];
  for (const format of uniqueFormats) {
    files.push(await exportReportFile(report, format));
  }
  return files;
}
