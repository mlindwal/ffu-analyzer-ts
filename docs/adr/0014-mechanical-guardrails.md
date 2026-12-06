# 0014. Conventions are enforced by `npm run check`, not by review

- Status: Accepted
- Date: 2026-12-05

## Context

People and AI agents change this repo quickly. A convention that only lives in a document is followed until someone
misses it; review catches some of it, late. Checks that run on every commit catch it at once and tell the author
exactly what to fix.

## Decision

`npm run check` is the definition of done. It runs as the pre-commit hook (`.githooks/pre-commit`) and in CI
(`.github/workflows/ci.yml`):

1. **Typecheck** three projects (`tsconfig.json` for Node, `src/web/tsconfig.json` and
   `src/web/tsconfig.test.json` for the browser, `convex/tsconfig.json`) on a strict base (`tsconfig.base.json`:
   `strict`, `exactOptionalPropertyTypes`, `noUncheckedIndexedAccess`, …) with Effect's language-service
   diagnostics as errors.
2. **Lint** with Biome (`biome.jsonc`):
   - layer boundaries with `noRestrictedImports` per folder (domain, server, web, convex),
   - no `any`, no `!`, no `@ts-ignore`, no barrel files, no floating promises, import types and extensions,
   - code shape: `noShadow`, `noNestedTernary`, `noIncrementDecrement`, `noExcessiveCognitiveComplexity`,
     `noExcessiveLinesPerFunction` (60) and `noExcessiveLinesPerFile` (300) outside tests and CSS, `noDefaultExport` outside
     files whose tool requires one,
   - rules already at zero that must stay there: `noImportCycles`, `noConsole`, `useExhaustiveSwitchCases`,
     `noMisusedPromises`, `noDeprecatedImports`, `noEvolvingTypes`, `useThrowOnlyError`.
3. **Comments**: `scripts/check-comments.ts` ([ADR 0001](0001-no-comments-in-code.md)).
4. **Docs**: `scripts/check-docs.ts`: every repository path named in a document exists (or is gitignored), every
   symbol named under a file heading exists in that file, no document cites line numbers, every ADR is in the index.
5. **Tests** with Vitest, then the production **build**.

Suppressions are not available: suppression comments are comments, and the checks reject them.

## Consequences

- A rule that seems wrong is changed here, in a new ADR, and in `biome.jsonc` or the check; never worked around
  locally.
- Size limits push long views and services apart into named pieces, which also replaces the comments that used to
  label sections.
- Tests are exempt from the size limits: a story reads best as one sequence. So is CSS, whose sections are
  described in `docs/modules.md` instead.
