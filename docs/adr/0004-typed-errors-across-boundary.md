# 0004. Typed errors travel from Convex to the browser

- Status: Accepted
- Date: 2026-12-05

## Context

A Convex handler reports failure by throwing. Without care, the browser receives an opaque message, server
internals can leak, and the UI cannot tell "the conversation's documents were replaced" from "the server crashed".
Inside the backend there is a second trap: when an action calls a mutation that throws, the action sees an untyped
exception.

## Decision

- Every failure that may reach the browser is a member of `AppError` in `src/domain/Errors.ts`, a union of
  `Schema.TaggedError`s with a user-facing line each in `describeAppError`.
- The runner (`exitToConvex` in `src/server/convex/run.ts`) encodes an `AppError` with Schema into
  `ConvexError` data. The browser (`toAppError` in `src/web/backend/Convex.ts`) decodes it back into the same type.
- A defect or interruption is logged in full on the server and replaced by `InternalError`; nothing internal
  reaches the user.
- Internal mutations called from actions return refusals as data, `{ ok: false, reason }`, and the action-side
  service turns them into `AppError`s (`ChatThreads.addQuestion`).
- Per-item problems that the user should see but that must not abort a batch are data, not errors: a failed file in
  an ingest job is a row with `status: 'failed'` and a reason (`Ingest.processFile` cannot fail).

## Consequences

- Adding a failure means adding a `Schema.TaggedError` to `AppError` and a line to `describeAppError`; the
  exhaustive `switch` makes the compiler point at the missing line.
- The UI branches on `_tag` (e.g. `ThreadNotFound` starts a new conversation).
- `src/server/convex/run.test.ts` checks the encoding round trip and that defects become `InternalError`.
