import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    projects: [
      'packages/core',
      'packages/demo-erp',
      'packages/report-export',
      'packages/adapters/*',
      'apps/api',
    ],
  },
});
