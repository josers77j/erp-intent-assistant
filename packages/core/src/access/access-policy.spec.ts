import { describe, expect, it } from 'vitest';
import { messages } from '../i18n/es.js';
import {
  ForbiddenError,
  PERMISSIONS,
  assertActionAccess,
  checkActionAccess,
  checkAssistantAccess,
  type TenantContext,
  type UserContext,
} from './index.js';

const promoTenant: TenantContext = { tenantId: 'tenant-1', plan: 'PROMO_INCLUDED' };
const lockedTenant: TenantContext = { tenantId: 'tenant-2', plan: 'LOCKED' };

const fullUser: UserContext = { userId: 'user-admin', permissions: PERMISSIONS };
const noAssistantUser: UserContext = {
  userId: 'user-no-assistant',
  permissions: ['suppliers.create', 'reports.view'],
};
const limitedUser: UserContext = {
  userId: 'user-limited',
  permissions: ['assistant.access', 'reports.view'],
};

describe('AccessPolicy', () => {
  it('denies LOCKED tenants even when the user has all permissions', () => {
    const decision = checkActionAccess(lockedTenant, fullUser, 'suppliers.create');

    expect(decision).toEqual({
      allowed: false,
      reason: 'TENANT_LOCKED',
      httpStatus: 403,
      message: messages.accessTenantLocked,
    });
    expect(checkAssistantAccess(lockedTenant, fullUser)).toEqual(decision);
  });

  it('denies users missing assistant.access on PROMO_INCLUDED tenants', () => {
    const decision = checkActionAccess(promoTenant, noAssistantUser, 'suppliers.create');

    expect(decision).toEqual({
      allowed: false,
      reason: 'ASSISTANT_ACCESS_MISSING',
      httpStatus: 403,
      message: messages.accessAssistantMissing,
      missingPermission: 'assistant.access',
    });
  });

  it('denies users with assistant.access who lack the module action permission', () => {
    const decision = checkActionAccess(promoTenant, limitedUser, 'suppliers.create');

    expect(decision).toEqual({
      allowed: false,
      reason: 'PERMISSION_MISSING',
      httpStatus: 403,
      message: messages.accessPermissionMissing,
      missingPermission: 'suppliers.create',
    });
  });

  it('allows actions when tenant plan is PROMO_INCLUDED and permissions are present', () => {
    expect(checkAssistantAccess(promoTenant, limitedUser)).toEqual({ allowed: true });
    expect(checkActionAccess(promoTenant, limitedUser, 'assistant.access')).toEqual({
      allowed: true,
    });
    expect(checkActionAccess(promoTenant, fullUser, 'suppliers.create')).toEqual({
      allowed: true,
    });
  });

  it('throws ForbiddenError (403) in assertActionAccess when denied and passes silently when allowed', () => {
    expect(() => assertActionAccess(promoTenant, fullUser, 'suppliers.create')).not.toThrow();

    let caught: unknown;
    try {
      assertActionAccess(promoTenant, limitedUser, 'suppliers.create');
    } catch (error) {
      caught = error;
    }

    expect(caught).toBeInstanceOf(ForbiddenError);
    if (caught instanceof ForbiddenError) {
      expect(caught.httpStatus).toBe(403);
      expect(caught.reason).toBe('PERMISSION_MISSING');
      expect(caught.missingPermission).toBe('suppliers.create');
      expect(caught.message).toBe(messages.accessPermissionMissing);
    }
  });
});
