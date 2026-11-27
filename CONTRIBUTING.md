# Contributing

Thank you for your interest in contributing to `erp-intent-assistant`!

## Conventions

- **Code & docs language:** English for identifiers, comments, commit messages, and technical documentation.
- **User-facing text:** Strictly Spanish (`es-SV`) for assistant messages, validation prompts, and demo UI labels.
- **TypeScript strictness:** No `any`, no non-null assertions (`!`), explicit return types on functions, and strict null/index checks enabled.
- **Privacy invariant:** Never persist prompts, entity records, or assistant responses to browser storage (`localStorage`, `sessionStorage`, `indexedDB`), disk, or logs. Never add `console.*` inside `packages/`.

## Local Checks

Before opening a pull request, run:

```bash
pnpm lint
pnpm typecheck
pnpm test
pnpm build
```

## License

By contributing, you agree that your contributions will be licensed under the [Apache-2.0 License](./LICENSE).
