export const PERMISSIONS = [
  'assistant.access',
  'users.create',
  'suppliers.create',
  'sales.create',
  'purchases.create',
  'reports.view',
] as const;

export type Permission = (typeof PERMISSIONS)[number];

export type TenantPlan = 'PROMO_INCLUDED' | 'LOCKED';

export interface TenantContext {
  readonly tenantId: string;
  readonly plan: TenantPlan;
}

export interface UserContext {
  readonly userId: string;
  readonly permissions: readonly Permission[];
}

export type AccessDenialReason =
  | 'TENANT_LOCKED'
  | 'ASSISTANT_ACCESS_MISSING'
  | 'PERMISSION_MISSING';
