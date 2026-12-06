# 0002. Effect 4 for all logic, on server and browser, pinned

- Status: Accepted
- Date: 2026-12-05

## Context

The app does a lot of I/O with partial failure: PDF parsing, embedding calls under rate limits, parallel database
writes, LLM tool calls, live subscriptions in the browser. Promise-based code hides which errors can happen and
makes every I/O boundary hard to replace in tests. The original app returned errors as answer text and parsed
tool arguments with an unchecked `JSON.parse`.

## Decision

- All logic is written with Effect 4 (`effect@4.2.0`), on the server (`src/server`) and in the browser
  (`src/web`, with `effect/ui`). Domain code (`src/domain`) is pure and uses Effect only for `Schema`, `Option`
  and friends.
- Every I/O boundary is a `Context.Service` with a live Layer and an in-memory or scripted Layer for tests.
  Layers are provided at the edge only: the Convex runners, `src/web/main.ts`, tests.
- Expected failures are `Schema.TaggedError`s in the error channel; infrastructure failures are defects.
- Untrusted data (Convex args, tool-call arguments, JSON, model output) goes through `Schema`.
- `effect` is pinned to an exact version because `effect/ui`, `effect/ai`, `effect/http`, `effect/reactivity`,
  `effect/persistence` and `@effect/ai-openai` are marked unstable.

## Consequences

- The type of every operation says what it needs and how it can fail; the compiler finds every caller when that
  changes.
- Retries, concurrency limits and timeouts are declarative (`Schedule`, `Effect.forEach` with `concurrency`).
- The agent, ingestion and UI are tested without network (`ScriptedLanguageModel`, `DocumentStore.layerMemory`,
  `Convex.layerTest`).
- Effect 4 is newer than most training data, so agents must read `node_modules/effect` docs rather than recall v3
  APIs. The `@effect/tsgo` diagnostics in `tsconfig.base.json` turn the common mistakes into type errors
  (`outdatedApi`, `floatingEffect`, `globalDate`, `processEnv`, `globalJson`, …).
- Upgrading Effect is a deliberate change that runs `npm run check`.
