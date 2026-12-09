# Architecture decision records

Code files carry no comments ([ADR 0001](0001-no-comments-in-code.md)). The reasons behind the code live here,
one decision per file; what each module promises and relies on lives in [docs/modules.md](../modules.md).

## When to write one

Write an ADR in the same change as the code when you:

- choose a library, service or model, or replace one,
- introduce or change an invariant that several files rely on (data scoping, error transport, citation rules),
- pick between approaches a reviewer could reasonably question (chunk boundaries, ranking, retry policy),
- add, relax or remove a guardrail (a lint rule, a check, a limit).

A change that only follows an existing ADR needs none. Bug fixes need none unless they change a decision.

## Rules

- Number sequentially: `NNNN-short-title.md`, and add a row to the index below. `npm run check` fails on an ADR
  missing from the index.
- An accepted ADR is not rewritten. To change course, write a new ADR that supersedes it and set the old one's
  status to `Superseded by NNNN`.
- Name files and symbols in backticks with their path (`src/domain/Retrieval.ts`); the docs check verifies they exist.
  Never cite line numbers: they move with every edit.

## Template

```markdown
# NNNN. Title in the imperative

- Status: Accepted | Superseded by NNNN
- Date: YYYY-MM-DD

## Context

The forces at play: the problem, constraints, what was observed.

## Decision

What we do, stated so that a reviewer can check a change against it.

## Consequences

What gets easier, what gets harder, and what enforces the decision (a test, a lint rule, a check).
```

## Index

| ADR                                                                    | Decision                                                                      | Status   |
| ---------------------------------------------------------------------- | ----------------------------------------------------------------------------- | -------- |
| [0001](0001-no-comments-in-code.md)                                    | No comments in code; decisions and invariants live in docs                    | Accepted |
| [0002](0002-effect-for-all-logic.md)                                   | Effect 4 for all logic, on server and browser, pinned                         | Accepted |
| [0003](0003-thin-convex-endpoints.md)                                  | Convex as the backend, with thin endpoints over Effect programs               | Accepted |
| [0004](0004-typed-errors-across-boundary.md)                           | Typed errors travel from Convex to the browser                                | Accepted |
| [0005](0005-job-scoped-data.md)                                        | All ingested data is scoped to an ingest job; the newest job wins             | Accepted |
| [0006](0006-server-side-ingestion.md)                                  | Server-side ingestion, one action per file, with write retries                | Accepted |
| [0007](0007-page-bounded-chunks.md)                                    | Extract per page and never let a chunk cross a page                           | Accepted |
| [0008](0008-hybrid-retrieval-rrf.md)                                   | Hybrid retrieval fused with reciprocal rank fusion                            | Accepted |
| [0009](0009-tool-agent-verified-citations.md)                          | A tool-using agent whose citations are verified against its reads             | Accepted |
| [0010](0010-revisions-from-filenames.md)                               | Revision metadata from filenames; flag superseded, don't hide them            | Accepted |
| [0011](0011-effect-ui-browser.md)                                      | Effect UI in the browser: pure update/view, I/O in Commands                   | Accepted |
| [0012](0012-conversations-without-sign-in.md)                          | Threads on the server, each browser remembers its own                         | Accepted |
| [0013](0013-golden-question-evals.md)                                  | Hand-checked golden questions with deterministic scoring                      | Accepted |
| [0014](0014-mechanical-guardrails.md)                                  | Conventions are enforced by `npm run check`, not by review                    | Accepted |
| [0015](0015-streaming-answers-through-drafts.md)                       | Stream answers through a draft row the thread query carries                   | Accepted |
| [0016](0016-project-overview-from-verified-extraction.md)              | A project overview extracted per section, every fact quoted                   | Accepted |
| [0017](0017-quantities-parsed-grouped-by-the-model-counted-by-code.md) | Quantities parsed, grouped by the model by id, added up by code               | Accepted |
| [0018](0018-quantity-revisions-diffed-by-code.md)                      | What a revision changed in the quantities is found by code, its marks checked | Accepted |
| [0019](0019-document-groups-titled-by-the-af.md)                       | The document list is grouped by number and titled by the AF's own list        | Accepted |
