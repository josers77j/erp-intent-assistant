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

export type QuotaBillingMode = 'FREE_TIER' | 'PAY_AS_YOU_GO';

export interface TenantQuota {
  readonly billingMode: QuotaBillingMode;
  readonly includedCredits: number;
  readonly maxCredits?: number;
  readonly overageRateUsd?: number;
}

export interface TenantContext {
  readonly tenantId: string;
  readonly plan: TenantPlan;
  readonly quota?: TenantQuota;
}

export interface UserContext {
  readonly userId: string;
  readonly permissions: readonly Permission[];
}

export type AccessDenialReason =
  | 'TENANT_LOCKED'
  | 'ASSISTANT_ACCESS_MISSING'
  | 'PERMISSION_MISSING';
