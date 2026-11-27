import js from '@eslint/js';
import tseslint from 'typescript-eslint';

const privacyRestrictions = [
  {
    selector: "Identifier[name='localStorage']",
    message: 'Browser persistent storage (localStorage) is forbidden by strict session-memory privacy.',
  },
  {
    selector: "Identifier[name='sessionStorage']",
    message: 'Browser sessionStorage is forbidden by strict session-memory privacy.',
  },
  {
    selector: "Identifier[name='indexedDB']",
    message: 'Browser indexedDB is forbidden by strict session-memory privacy.',
  },
];

export default tseslint.config(
  {
    ignores: [
      '**/dist/**',
      '**/coverage/**',
      '**/.angular/**',
      '**/node_modules/**',
      'eslint.config.mjs',
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ['**/*.ts'],
    rules: {
      '@typescript-eslint/no-explicit-any': 'error',
      '@typescript-eslint/explicit-function-return-type': [
        'error',
        {
          allowExpressions: true,
        },
      ],
      '@typescript-eslint/no-non-null-assertion': 'error',
      'no-restricted-syntax': ['error', ...privacyRestrictions],
    },
  },
  {
    files: ['packages/**/*.ts'],
    rules: {
      'no-console': 'error',
    },
  },
);
