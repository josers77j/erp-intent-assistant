import { describe, expect, it } from 'vitest';
import { PACKAGE_NAME as CORE_PACKAGE_NAME } from '@erp-intent/core';
import { PACKAGE_NAME } from './index.js';

describe('@erp-intent/adapter-openai-compatible', () => {
  it('exports package metadata and links core', () => {
    expect(PACKAGE_NAME).toBe('@erp-intent/adapter-openai-compatible');
    expect(CORE_PACKAGE_NAME).toBe('@erp-intent/core');
  });
});
