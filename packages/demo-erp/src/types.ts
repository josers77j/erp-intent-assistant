import type { Assumption } from '@erp-intent/core';

export type UserRole = 'cashier' | 'admin' | 'seller';

export interface DemoUser {
  readonly id: string;
  readonly name: string;
  readonly email: string;
  readonly role: UserRole;
  readonly createdAt: string;
}

export type SupplierStatus = 'active' | 'inactive';

export interface DemoSupplier {
  readonly id: string;
  readonly name: string;
  readonly status: SupplierStatus;
  readonly isTaxpayer: boolean;
  readonly nit?: string;
  readonly nrc?: string;
  readonly economicActivity?: string;
  readonly email: string;
  readonly createdAt: string;
}

export interface DemoCustomer {
  readonly id: string;
  readonly name: string;
  readonly email: string;
}

export interface DemoProduct {
  readonly id: string;
  readonly code: string;
  readonly name: string;
  readonly unitPrice: number;
  readonly stock: number;
}

export interface OrderLine {
  readonly productId: string;
  readonly productName: string;
  readonly code: string;
  readonly quantity: number;
  readonly unitPrice: number;
  readonly subtotal: number;
}

export interface DemoSalesOrder {
  readonly id: string;
  readonly code: string;
  readonly customerId: string;
  readonly customerName: string;
  readonly date: string;
  readonly lines: readonly OrderLine[];
  readonly total: number;
}

export interface DemoPurchaseOrder {
  readonly id: string;
  readonly code: string;
  readonly supplierId: string;
  readonly supplierName: string;
  readonly date: string;
  readonly lines: readonly OrderLine[];
  readonly total: number;
}

export interface ReportColumn {
  readonly key: string;
  readonly label: string;
  readonly format?: 'text' | 'currency' | 'date' | 'number';
}

export interface ReportSummary {
  readonly rowCount: number;
  readonly totalAmount: number;
}

export interface TabularReport {
  readonly id: string;
  readonly title: string;
  readonly generatedAt: string;
  readonly columns: readonly ReportColumn[];
  readonly rows: readonly Readonly<Record<string, string | number>>[];
  readonly assumptions: readonly Assumption[];
  readonly summary: ReportSummary;
}
