import { messages } from '../i18n/es.js';
import { ForbiddenError } from './forbidden-error.js';
import type {
  AccessDenialReason,
  Permission,
  TenantContext,
  UserContext,
} from './permissions.js';

export type AccessDecision =
  | { readonly allowed: true }
  | {
      readonly allowed: false;
      readonly reason: AccessDenialReason;
      readonly httpStatus: 403;
      readonly message: string;
      readonly missingPermission?: Permission;
    };

function deny(
  reason: AccessDenialReason,
  message: string,
  missingPermission?: Permission,
): AccessDecision {
  if (missingPermission !== undefined) {
    return {
      allowed: false,
      reason,
      httpStatus: 403,
      message,
      missingPermission,
    };
  }
  return {
    allowed: false,
    reason,
    httpStatus: 403,
    message,
  };
}

export function checkAssistantAccess(tenant: TenantContext, user: UserContext): AccessDecision {
  if (tenant.plan === 'LOCKED') {
    return deny('TENANT_LOCKED', messages.accessTenantLocked);
  }
  if (!user.permissions.includes('assistant.access')) {
    return deny('ASSISTANT_ACCESS_MISSING', messages.accessAssistantMissing, 'assistant.access');
  }
  return { allowed: true };
}

export function checkActionAccess(
  tenant: TenantContext,
  user: UserContext,
  permission: Permission,
): AccessDecision {
  const baseDecision = checkAssistantAccess(tenant, user);
  if (!baseDecision.allowed) {
    return baseDecision;
  }
  if (permission === 'assistant.access') {
    return { allowed: true };
  }
  if (!user.permissions.includes(permission)) {
    return deny('PERMISSION_MISSING', messages.accessPermissionMissing, permission);
  }
  return { allowed: true };
}

export function assertActionAccess(
  tenant: TenantContext,
  user: UserContext,
  permission: Permission,
): void {
  const decision = checkActionAccess(tenant, user, permission);
  if (!decision.allowed) {
    throw new ForbiddenError(decision.reason, decision.message, decision.missingPermission);
  }
}
