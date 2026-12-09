# AGENTS.md

FFU Analyzer: upload a Swedish tender package (förfrågningsunderlag, "FFU") and ask grounded
questions about it. Convex backend (database, file storage, actions), Effect 4 for all logic,
Effect UI (`effect/ui`) for the browser app, OpenAI as the model provider.

## Definition of done

```bash
npm run check   # typecheck (3 projects + Effect diagnostics) → lint → test → build
```

A change is done when `npm run check` is green and the docs it touches are updated in the same change.
`lint` is Biome plus two repo checks: no comments in code files, and docs in step with the code
([ADR 0014](docs/adr/0014-mechanical-guardrails.md)).
A change is green only if `npm run check` is. The pre-commit hook and CI run the same command.
Never make it green by weakening config: no new `// @ts-ignore`, `biome-ignore`, rule overrides,
`any`, `!`, `as` casts on Effect types or per-file exemptions. If a rule seems wrong, stop and say so.

## No comments in code; knowledge lives in docs

Code files (`.ts`, `.js`, `.json[c]`, `.css`, `.html`, tests and scripts included) carry no comments
([ADR 0001](docs/adr/0001-no-comments-in-code.md)); `npm run lint` rejects them. Put each kind of knowledge where it belongs:

- **What a thing does**: say it with names. Extract a named function or constant, rename a test so its title states
  the behaviour, rename a fixture after what makes it special.
- **What a module promises and relies on** (invariants, magic values that must match elsewhere, browser quirks):
  `docs/modules.md`, under the file's heading. Symbols named there in backticks must exist in that file.
- **Why it is built this way** (a choice a reviewer could question): an ADR in `docs/adr/`, following its README.
  Add one in the same change when you choose a library, change a cross-file invariant, or add or relax a guardrail.
- **Domain words** (AF, ÄTA, ändrings-PM, …): `docs/GLOSSARY.md`.

Docs name code by path and symbol, never by line number. Moving or renaming a symbol named in the docs fails
`lint:docs` until the docs follow.

## Code shape

Biome enforces, outside tests: functions ≤ 60 lines, files ≤ 300 lines (CSS exempt), bounded cognitive complexity,
no nested ternaries, no `++`/`--`, no shadowed names, no default exports (except where a tool requires one), no import
cycles, no `console`. When a limit trips, split along a seam: a view into named pieces (`chat/components/ChatView.ts`),
messages into their own module to avoid a cycle (`ChatPanelMessage.ts`), an Effect into named steps
(`viewer/PdfPages.ts`).

## Effect 4: read the local docs, not your memory

This repo uses **Effect 4** (`effect@4.2.0`, pinned). Most Effect code in training data is v3 and
many APIs were renamed or moved (`Context.Service` not `Effect.Service`, `Config.Redacted` not
`Config.redacted`, `Schema.TaggedError` from `effect`, `effect/ui`, `effect/ai`, …).

Before using an Effect API, confirm it exists:

- `node_modules/effect/AGENTS.md`: conventions and an index of examples
- `node_modules/effect/ai-docs/src/**`: runnable examples (Effect UI: `90_ui/*/LLMS.md`)
- `node_modules/effect/dist/<Module>.d.ts`: the source of truth for signatures

The `outdatedApi` diagnostic catches many v3 leftovers at typecheck time.

## Layout and dependency rules

```
src/domain/   Pure, shared by server and browser. Schemas, branded types, tagged errors, pure functions.
src/server/   Backend Effect services and Layers (OpenAI, PDF parsing, retrieval, repos over Convex ctx).
src/web/      Effect UI browser app. Talks to the backend only through Convex.
convex/       Convex endpoints, schema.ts and _generated/. Thin: decode → run an Effect from src/server → encode.
```

| From         | May import                                                                                                                                           | Must not import                                          |
| ------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------- |
| `src/domain` | `effect`, `effect/ui` (Query tags), other domain files `./X.ts`                                                                                      | anything else: no Convex, OpenAI, Node, DOM              |
| `src/server` | `#domain/*`, `effect`, `openai`, `unpdf`, `convex/server` types                                                                                      | `src/web`, `effect/ui`, `convex/react\|browser`          |
| `src/web`    | `#domain/*`, `effect`, `effect/ui*`, `convex/browser`, `convex/_generated/{api,dataModel}.js`, `pdfjs-dist` (narrow-screen viewer, loaded on demand) | `src/server`, other `convex/*` files, `openai`, `node:*` |
| `convex/`    | `#server/*`, `#domain/*`, `convex/*`                                                                                                                 | `src/web`, `effect/ui`, relative `../src/...`            |

Biome (`biome.jsonc`, `noRestrictedImports` overrides) and the per-environment tsconfigs enforce these
rules: `tsconfig.json` (Node, no DOM), `src/web/tsconfig.json` (DOM, no Node), `convex/tsconfig.json`.

### Imports

- Across layers, use subpath imports from `package.json#imports`: `#domain/FfuDocument`, `#server/Llm`
  (no extension). Never use relative paths across layers.
- Within a layer, use relative imports **with** the `.ts` extension: `./FfuDocument.ts`.
- Convex generated code is JavaScript. Write `import { api } from '../../convex/_generated/api.js'`.
  A `.ts` suffix typechecks but breaks the Convex and Vite bundlers, so lint bans it.
- No barrel files (`index.ts` re-exports).

## Effect conventions (enforced by `@effect/tsgo` diagnostics during typecheck)

- **Services**: `class X extends Context.Service<X, { … }>()('ffu-analyzer-ts/…') {}` with
  `static readonly layer` (live) and an in-memory/fake Layer for tests (`layerMemory`, `layerTest`).
  Call one from outside with `X.use((x) => x.method(…))`.
  The key is `ffu-analyzer-ts/<path minus src/>/<Class>` (`deterministicKeys` tells you the exact string).
- **Functions**: `Effect.fn('X.method')(function* (…) { … })` for anything worth a span. Plain
  pure functions stay plain (see `src/domain/FfuDocument.ts`).
- **Errors**: `class FooError extends Schema.TaggedError<FooError>()('FooError', { … }) {}`.
  No `throw`, no `try/catch` in Effect code, no global `Error` in the error channel, no `unknown` errors.
  Wrap promise APIs with `Effect.tryPromise({ try, catch: (cause) => new FooError({ cause }) })`.
- **Untrusted data** goes through `Schema`: Convex args, LLM tool-call arguments, structured LLM output,
  JSON. Never use `JSON.parse` or hand-written type guards (`Predicate.*` exists).
- **Config and secrets**: `Config.Redacted('OPENAI_API_KEY')`, never `process.env`.
- **Ambient effects** go through services: `Effect.log*` not `console`, `Clock`/`DateTime` not `Date.now`,
  `Effect.sleep`/`Schedule` not timers, `Effect.forEach(…, { concurrency })` not `Promise.all`.
- **Provide Layers at the edge** (Convex endpoint adapter, `src/web/main.ts`, tests), never deep inside logic.
- **Data crossing into Convex** is plain and serializable: `null`, not `undefined` or `Option`, in stored shapes.

## Convex conventions

- Endpoint files in `convex/` only declare `query`/`mutation`/`action`, validate args with `v`, and
  delegate to an Effect program from `src/server` through the runners in `src/server/convex/run.ts`:

  ```ts
  export const ask = action({
    args: { … },
    handler: (ctx, input): Promise<string> => runAction(ctx, ChatAgent.use((a) => a.answer(input)), ChatAgentLive),
  })
  ```

  `runQuery`/`runMutation` provide `QueryCtx`/`MutationCtx`; `runAction` builds the given Layer on `ActionCtx`.
  Annotate action handler return types (the generated `api` type is circular otherwise).
  Business logic in `convex/` is a review failure.
- Programs fail only with `AppError` members (`src/domain/Errors.ts`). The runner sends them as `ConvexError`
  data, and the browser decodes them back. Add a new failure by adding a `Schema.TaggedError` there,
  plus a line in `describeAppError`. Defects become `InternalError` and are logged on the server.
- Database/storage calls run as `Effect.promise` (infrastructure failures are defects).
- After changing function signatures in `convex/`, run `npx convex codegen` (or keep `npx convex dev` running).
- `'use node'` only in files that need Node (PDF parsing, OpenAI SDK). Those files may export actions only.
- Documents are capped at 1 MiB, so large text goes to file storage (`ctx.storage`). See `convex/schema.ts`.
- Use real `Id<'table'>` values for references, never array positions.
- Data written by ingestion is scoped to an `ingestJobs` row. Queries only read the newest job; a new job
  hides older data at once and `ingestJobs.cleanupStale` deletes it in batches. Keep that invariant.
- Actions call mutations through `withWriteRetry` (`src/server/convex/writeRetry.ts`): parallel ingest
  exceeds the deployment's write rate, and Convex rejects instead of queueing. Keep batches small.
- An internal mutation called from an action returns refusals as data (`{ ok: false, reason }`) and the
  action-side service turns them into `AppError`s: a failing mutation reaches the action as an untyped throw.
- Logs: `Effect.log*` shows up in `npx convex logs` (the runner provides each invocation's console).
- `npx convex dev` reloads on changes under `convex/`; after editing only `src/server`, touch an endpoint
  file if the running deployment still behaves like the old code.
- Secrets live in the deployment: `npx convex env set OPENAI_API_KEY …`. Never put them in `.env*` or code.

## Effect UI conventions (`src/web`)

Read `node_modules/effect/ai-docs/src/90_ui/01_basics/LLMS.md` and `02_composition/LLMS.md` first.

- Components are Schemas (props, model, message, events) plus pure `init`/`update`/`view`.
  Messages are past-tense facts (`SubmittedQuestion`, `SucceededAsk`).
- I/O happens only in `Command.Service`s declared in the file of the component that runs them.
  Components provide their own domain Layers with `Component.provide`. `main.ts` provides platform Layers
  (Convex, HTTP, `localStorage` as a `KeyValueStore`) plus app-wide shared state that every reader must
  see as one value (`chat/ConversationHistory.ts`).
- Folder layout follows `02_composition/70_project-structure.ts`: `queries/`, `kit/`, `components/`,
  feature folders (`chat/`, `ingest/`), `pages/`. `backend/Convex.ts` is the platform service for all
  Convex calls (`query`/`mutation`/`action` as Effects, `watch` as a Stream). Live data is a
  `Query.StreamService` over `convex.watch` (see `queries/LiveIngestProgress.ts`).
- Stories and Scenes use the `…NoDeps` component; supply query results with `s.loaded(name, value)`.
- Cross-panel state lives in the nearest common parent (`App` owns which page the viewer shows); children
  report with `events` + `$.emit`, the parent maps them with `onEmit`.
- Model output is untrusted text: render it with `Markdown.view` over `MarkdownParser.parseMarkdownLenient`
  (no raw HTML), never as HTML. See `chat/components/AnswerView.ts`.
- `AsyncResult.Failure` carries a `Cause`; show it with `kit/describeFailure.ts`.
- Web tests are typechecked by `src/web/tsconfig.test.json` (part of `typecheck:web`).
- Test `update` with `Story`, the view with `Scene`, and only a few `Play`s (`10_testing/LLMS.md`).

## Tests

- Colocate tests as `*.test.ts` (`scripts/*.test.ts` run too). Use `@effect/vitest` (`it.effect`, `it.effect.prop`) and `assert`.
- Tests never touch the network or a real Convex deployment. Fakes available:
  `DocumentStore.layerMemory` (+ `DocumentStoreMemory`), `IngestJobs.layerMemory` (+ `IngestJobsMemory`),
  `PdfText.layerTest` (pages split on `\f`), `Embeddings.layerTest()` (bag-of-words vectors),
  `Retriever.layerMemory` (word overlap over `DocumentStore.layerMemory`), `ChatThreads.layerMemory`,
  `ScriptedLanguageModel.layer([...turns])` (records prompts in `ScriptedPrompts`),
  `OverviewSections.layerMemory({ current })` (+ `OverviewSectionsMemory`),
  `Convex.layerTest({ 'chat:ask': … })` and `ConversationHistory.layerMemory` for the browser. Retries and backoff: fork, then `TestClock.adjust`.
- Compare failures with `Effect.flip` + `deepStrictEqual`, not whole `Exit`s (those carry stack annotations).
- Domain logic gets table tests on **real FFU filenames/text** plus a property test where it makes sense.
  Pattern: `src/domain/FfuDocument.test.ts`.

## Evals

After changing the overview's prompts, sources or verification, run `npm run eval:overview`.
After changing the prompt, tools, retrieval or chunking, run `npm run eval` (needs a seeded deployment,
costs OpenAI calls) and compare with the last result in `docs/PLAN.md`. Add a case to `evals/cases.ts` for
every wrong answer you fix: question, expected file + page, short fact patterns.

## Data and secrets

- `data/` (the FFU package) is gitignored. Never commit tender documents or derived text.
  Eval cases may name files, pages and short facts (a date, an amount), never quoted passages.
  Eval reports contain answers, so `evals/results/` is gitignored too.
- The OpenAI key is personal. Never print it, log it, or write it to a file.

## Unstable APIs

`effect/ui`, `effect/ai`, `effect/http`, `effect/reactivity`, `effect/persistence` and `@effect/ai-openai` are marked unstable
and allow-listed in `tsconfig.base.json`. `effect` is pinned to an exact version for that reason;
upgrade deliberately and run `npm run check`.

## Plan

`docs/PLAN.md` holds the phased roadmap and its status. Update it when a phase step lands.
