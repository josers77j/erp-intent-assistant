import type { TabularReport } from '@erp-intent/demo-erp';
import ExcelJS from 'exceljs';
import { describe, expect, it } from 'vitest';
import { exportReportFile, exportReportFiles } from './index.js';

const SAMPLE_REPORT: TabularReport = {
  id: 'reports.sales',
  title: 'Reporte de ventas',
  generatedAt: '2026-11-30T12:00:00.000Z',
  columns: [
    { key: 'code', label: 'Código', format: 'text' },
    { key: 'customerName', label: 'Cliente', format: 'text' },
    { key: 'date', label: 'Fecha', format: 'date' },
    { key: 'total', label: 'Total', format: 'currency' },
  ],
  rows: [
    { code: 'OV-101', customerName: 'Ana Martínez', date: '2026-05-08', total: 46.5 },
    { code: 'OV-102', customerName: 'Comercial El Sol', date: '2026-05-21', total: 60 },
  ],
  assumptions: [
    { key: 'year', label: 'Año', value: '2026', display: '2026', editable: true },
    { key: 'from', label: 'Desde', value: '2026-05-01', display: '01/05/2026', editable: true },
    { key: 'to', label: 'Hasta', value: '2026-05-31', display: '31/05/2026', editable: true },
  ],
  summary: { rowCount: 2, totalAmount: 106.5 },
};

describe('@erp-intent/report-export', () => {
  it('exports JSON with assumptions, columns, rows, and summary', async () => {
    const file = await exportReportFile(SAMPLE_REPORT, 'json');
    expect(file.format).toBe('json');
    expect(file.filename).toBe('reporte-de-ventas.json');
    expect(typeof file.content).toBe('string');

    const parsed = JSON.parse(String(file.content)) as {
      title: string;
      assumptions: unknown[];
      rows: unknown[];
      summary: { rowCount: number; totalAmount: number };
    };
    expect(parsed.title).toBe('Reporte de ventas');
    expect(parsed.assumptions).toHaveLength(3);
    expect(parsed.rows).toHaveLength(2);
    expect(parsed.summary).toEqual({ rowCount: 2, totalAmount: 106.5 });
  });

  it('exports a valid XLSX workbook readable back by exceljs', async () => {
    const file = await exportReportFile(SAMPLE_REPORT, 'xlsx');
    expect(file.format).toBe('xlsx');
    expect(file.filename).toBe('reporte-de-ventas.xlsx');
    expect(file.content).toBeInstanceOf(Uint8Array);

    if (file.content instanceof Uint8Array) {
      expect(file.content[0]).toBe(0x50);
      expect(file.content[1]).toBe(0x4b);

      const copy = new ArrayBuffer(file.content.byteLength);
      new Uint8Array(copy).set(file.content);
      const wb = new ExcelJS.Workbook();
      await wb.xlsx.load(copy);
      const sheet = wb.getWorksheet('Reporte');
      expect(sheet).toBeDefined();
      expect(sheet?.getRow(1).getCell(1).value).toBe('Reporte de ventas');
      expect(sheet?.getRow(3).getCell(1).value).toBe('Año:');
      expect(sheet?.getRow(3).getCell(2).value).toBe('2026');
    }
  });

  it('exports a valid PDF starting with %PDF-', async () => {
    const file = await exportReportFile(SAMPLE_REPORT, 'pdf');
    expect(file.format).toBe('pdf');
    expect(file.filename).toBe('reporte-de-ventas.pdf');
    expect(file.content).toBeInstanceOf(Uint8Array);

    if (file.content instanceof Uint8Array) {
      const header = new TextDecoder().decode(file.content.slice(0, 5));
      expect(header).toBe('%PDF-');
    }
  });

  it('deduplicates formats in exportReportFiles', async () => {
    const files = await exportReportFiles(SAMPLE_REPORT, ['xlsx', 'pdf', 'xlsx']);
    expect(files.map((f) => f.format)).toEqual(['xlsx', 'pdf']);
  });
});
