export type ReportExportFormat = 'xlsx' | 'pdf' | 'json';

export interface ExportedReportFile {
  readonly format: ReportExportFormat;
  readonly filename: string;
  readonly mimeType: string;
  readonly content: Uint8Array | string;
}
