# Contributing to See Song (`Widgit-app`)

Contributions, bug reports, and pull requests are welcome.

## Development Setup

```bash
npm install
npm run dev
```

## Verification Before Opening a Pull Request

Run typechecking, repository checks, and tests locally before submitting:

```bash
npm run lint
npm run test:unit
npm run build
```

For end-to-end tests (requires Playwright browsers):

```bash
npm run test:e2e
```

## Pull Request Guidelines

- Keep pull requests focused on a single bug fix, feature, or documentation improvement.
- Add or update unit/E2E tests covering behavioral changes.
- Reference the related GitHub issue (for example, `Fixes #33`) in the pull request description.
- All contributions are licensed under the project's [MIT License](LICENSE).
