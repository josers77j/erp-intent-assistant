import type { AccessDenialReason, Permission } from './permissions.js';

export class ForbiddenError extends Error {
  readonly httpStatus = 403 as const;
  readonly reason: AccessDenialReason;
  readonly missingPermission?: Permission;

  constructor(reason: AccessDenialReason, message: string, missingPermission?: Permission) {
    super(message);
    this.name = 'ForbiddenError';
    this.reason = reason;
    if (missingPermission !== undefined) {
      this.missingPermission = missingPermission;
    }
  }
}
