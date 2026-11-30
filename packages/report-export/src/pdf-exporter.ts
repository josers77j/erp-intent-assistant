import type { TabularReport } from '@erp-intent/demo-erp';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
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

function formatCellValue(value: string | number | undefined, format?: string): string {
  if (value === undefined) {
    return '';
  }
  if (format === 'currency' && typeof value === 'number') {
    return `$${value.toFixed(2)}`;
  }
  return String(value);
}

export async function exportReportToPdf(report: TabularReport): Promise<ExportedReportFile> {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'a4' });
  doc.setFontSize(15);
  doc.text(report.title, 40, 44);

  doc.setFontSize(10);
  let cursorY = 64;
  doc.text(`Generado: ${report.generatedAt}`, 40, cursorY);
  cursorY += 16;

  if (report.assumptions.length > 0) {
    const assumptionsLine = report.assumptions
      .map((item) => `${item.label}: ${item.display}`)
      .join(' · ');
    doc.text(assumptionsLine, 40, cursorY);
    cursorY += 18;
  }

  autoTable(doc, {
    startY: cursorY,
    head: [report.columns.map((column) => column.label)],
    body: report.rows.map((row) =>
      report.columns.map((column) => formatCellValue(row[column.key], column.format)),
    ),
    foot: [
      [
        `Registros: ${report.summary.rowCount}`,
        '',
        'Total',
        `$${report.summary.totalAmount.toFixed(2)}`,
      ],
    ],
  });

  const arrayBuffer = doc.output('arraybuffer');
  return {
    format: 'pdf',
    filename: `${sanitizeFilename(report.title)}.pdf`,
    mimeType: 'application/pdf',
    content: new Uint8Array(arrayBuffer),
  };
}
