# 0003. Convex as the backend, with thin endpoints over Effect programs

- Status: Accepted
- Date: 2026-12-05

## Context

The app needs a database, file storage for PDFs, vector and full-text search, background processing that
survives a closed tab, and live updates for ingest progress and chat. Convex provides all of them in one
deployment. Its rules shape the code: queries are read-only and reactive, mutations are transactional and cannot
call external APIs, actions can call anything but reach the database only through queries and mutations, and
vector search is available only in actions.

## Decision

- Convex is the backend. Endpoint files in `convex/` declare `query`/`mutation`/`action`, validate arguments with
  `v`, and delegate to an Effect program from `src/server` through `runQuery`, `runMutation` or `runAction` in
  `src/server/convex/run.ts`. Business logic in `convex/` is a review failure.
- The invocation's context is provided as a service (`QueryCtx`, `MutationCtx`, `ActionCtx` in
  `src/server/convex/ConvexCtx.ts`), so service interfaces never take `ctx`.
- Database-side code (`*Queries.ts`) runs inside queries and mutations; action-side services (`DocumentStore`,
  `IngestJobs`, `ChatThreads`) call it through `internal.*` functions.
- `runAction` builds the action's Layer per invocation; a Layer that fails to build (a missing `OPENAI_API_KEY`)
  is a deployment error and becomes a defect.
- The runner provides the invocation's `console` to Effect's `Console` on every run. Convex installs a fresh
  `console` per invocation and shows only what goes through it, while Effect remembers the first one it saw:
  without this, every log after the first invocation disappears.
- Database and storage calls run as `Effect.promise`: their failures are infrastructure problems that Convex
  retries or reports.

## Consequences

- Logic is testable without Convex; `convex/` stays a thin adapter.
- Some flows are split by Convex's rules, e.g. retrieval embeds and runs the vector search in an action, then
  fuses with full-text search in a query ([ADR 0008](0008-hybrid-retrieval-rrf.md)).
- `'use node'` files (OpenAI SDK, PDF parsing) may export actions only.
- After changing a function signature in `convex/`, `npx convex codegen` regenerates `convex/_generated`.
