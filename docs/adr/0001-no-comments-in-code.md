# 0001. No comments in code; decisions and invariants live in docs

- Status: Accepted
- Date: 2026-12-05

## Context

The code had grown about 300 comments: module overviews, invariants, field meanings, the reasons behind
retries and batch sizes. Comments drift from the code they describe, nothing checks them, and an AI agent reads
a stale comment as confidently as a current one. Knowledge that matters across files (why data is scoped to a
job, why chunks stop at page boundaries) was scattered across the files it touches, so there was no single place
to look it up or to review a change to it.

## Decision

- Code files contain no comments of any kind: `//`, `/* */`, JSDoc, HTML comments, and comments in JSON with
  comments (tsconfig, wrangler). This includes tests, scripts and stylesheets. Suppression comments
  (`biome-ignore`, `@ts-expect-error`) are comments too, so they are banned with the rest.
- Code explains itself through names: of functions, constants, types, Schema fields and test cases. A magic
  number becomes a named constant; a non-obvious branch becomes a named function.
- Text that is part of the product stays in code as data: tool descriptions and Schema `annotate({ description })`
  that the model reads, user-facing messages.
- **Why** goes into an ADR under `docs/adr/`. **What a module promises and relies on** goes into
  `docs/modules.md`, under the file's heading. The vocabulary of the domain is in `docs/GLOSSARY.md`.
- Documentation names files and symbols, never line numbers.

## Consequences

- `scripts/check-comments.ts` fails `npm run check` on any comment in a tracked `.ts`, `.js`, `.json`, `.jsonc`,
  `.css` or `.html` file. It understands strings, template literals and regex literals, so `'https://…'` and
  `/\/\//` are not comments (`scripts/comments.ts`, tested in `scripts/comments.test.ts`).
- `scripts/check-docs.ts` fails `npm run check` when a document names a repository path that does not exist, or
  names a symbol under a file heading that the file does not contain. Separate docs cannot silently rot.
- Changing a decision or an invariant now means touching a document in the same change, which a reviewer sees.
- Shell scripts and YAML (`.githooks/pre-commit`, `.github/workflows/ci.yml`) are kept comment-free by
  convention; the checker does not parse them.
