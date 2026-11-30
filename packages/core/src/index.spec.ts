import { describe, expect, it } from 'vitest';
import { PACKAGE_NAME, messages } from './index.js';

describe('@erp-intent/core', () => {
  it('exports package metadata and Spanish message catalog', () => {
    expect(PACKAGE_NAME).toBe('@erp-intent/core');
    expect(messages.accessTenantLocked.length).toBeGreaterThan(0);
    expect(messages.accessAssistantMissing.length).toBeGreaterThan(0);
    expect(messages.accessPermissionMissing.length).toBeGreaterThan(0);
  });
});
