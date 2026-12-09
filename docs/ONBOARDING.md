# Onboarding

Welcome to the FFU Analyzer. This guide gets you from a fresh clone to making your first change with
confidence. It assumes you can program, but not necessarily in TypeScript, Effect or Convex.

Read it top to bottom once. Afterwards, [The three flows](#part-4-the-three-flows) is the part to keep open
beside the code.

1. [What the product does](#part-1-what-the-product-does)
2. [Set up and daily workflow](#part-2-set-up-and-daily-workflow)
3. [Primers: TypeScript, Effect, Convex](#part-3-primers) (only what this code uses)
4. [The three flows](#part-4-the-three-flows): ingestion, retrieval, the agent and citations
5. [Cross-cutting design](#part-5-cross-cutting-design): errors, job scoping, rate limits, the browser
6. [Testing and evals](#part-6-testing-and-evals)
7. [Making common changes](#part-7-making-common-changes)
8. [Known limitations](#part-8-known-limitations) and [constants](#constants)

**Other documents**, and when to read them:

| Document                     | Read it when                                                                                   |
| ---------------------------- | ---------------------------------------------------------------------------------------------- |
| [README.md](../README.md)    | You need the live URL, or a quick summary of what was built and what's next                    |
| [AGENTS.md](../AGENTS.md)    | Before your first change: the rules that `npm run check` and reviews enforce                   |
| [modules.md](modules.md)     | You need to know what a module promises and relies on (code files carry no comments)           |
| [adr/](adr/README.md)        | You wonder _why_ something is built the way it is, or you're about to change a decision        |
| [GLOSSARY.md](GLOSSARY.md)   | You meet a Swedish construction or procurement term (FFU, AF, KFU, AMA, …)                     |
| [DEEP-DIVE.md](DEEP-DIVE.md) | You work on citations, retrieval or revision handling and want the trade-offs and alternatives |
| [PLAN.md](PLAN.md)           | You want the roadmap: what's done, what's open                                                 |

---

## Part 1: What the product does

A contractor pricing a public tender receives a package of 20–40 PDFs, the FFU (förfrågningsunderlag).
They need answers like "when must the work be finished?" or "what penalty applies if we're late?", and they
need to **trust** them, because a wrong answer costs money.

The app:

1. **Ingests** the PDFs: extracts text page by page, cuts it into chunks, embeds them and stores everything
   in Convex.
2. **Answers questions** with an LLM agent that searches the documents and reads pages through tools,
   instead of answering from memory or receiving whole documents.
3. **Cites pages**, and keeps a citation only if a tool really returned that page. Each citation is a chip
   that opens the PDF at that page.
4. **Knows about revisions**: `10.1 … rev. 2025-05-13.pdf` replaces `10.1 ….pdf`, and the change memos
   (KFU / Ändrings-PM) amend everything else. The model is told which documents are superseded.

The guiding idea: _grounded, revision-aware Q&A with verifiable citations, built so that it is safe to change._

### Architecture at a glance

```mermaid
flowchart LR
  subgraph Browser["Browser (src/web, Effect UI)"]
    UI[NewProject · IngestStatus · DocumentList · ChatPanel · PdfViewer]
  end
  subgraph Convex["Convex deployment (convex/ → src/server)"]
    Q[queries / mutations<br/>database access]
    A[actions<br/>OpenAI calls, PDF parsing]
    DB[(tables: documents, pages,<br/>chunks + vector & text index,<br/>threads, messages, ingestJobs)]
    S[(file storage: PDFs)]
  end
  OAI[OpenAI<br/>gpt-5.4 + text-embedding-3-small]

  UI -- "upload, start job (mutation)" --> Q
  UI -- "ask (action)" --> A
  UI -. "live queries (watch)" .-> Q
  A -- "runQuery / runMutation" --> Q
  Q --> DB
  A --> S
  A --> OAI
```

### Folder layout and the rule that holds it together

```
src/domain/   Pure logic and data shapes. No I/O. Shared by server and browser.
src/server/   Services that do I/O: OpenAI, PDF parsing, retrieval, database access via Convex.
src/web/      The browser app (Effect UI). Talks to the backend only through Convex.
convex/       Thin Convex endpoints: validate args → run an Effect program from src/server.
evals/        Golden questions and their scoring.
scripts/      Seed and eval runners, and the comment and docs checks.
docs/         This guide, module reference, ADRs, glossary, plan.
```

Dependencies only point one way (web → domain, server → domain, convex → server). This is enforced, not
just agreed: lint (`biome.jsonc`) and separate tsconfigs reject a wrong import, such as browser code importing
OpenAI or domain code touching Convex. The full table is in [AGENTS.md](../AGENTS.md).

---

## Part 2: Set up and daily workflow

### First run

You need Node 24+, an OpenAI API key and the FFU document set (ask the team for the zip; tender documents
are never committed, and `data/` is gitignored).

```bash
npm install
npx convex dev                                 # terminal 1: the backend; keep it running
npx convex env set OPENAI_API_KEY your-key     # terminal 2: the key lives in the deployment, never in a file
npm run dev                                    # terminal 2: the frontend on http://localhost:5173
npm run seed                                   # upload everything under data/ and start ingestion
```

The first `npx convex dev` asks whether to log in or to run a local deployment without an account; either
works for development. Seeding takes a minute or two; watch the progress in the sidebar, then ask a
question. The [README](../README.md#getting-started) has the same steps with more detail.

### Commands

| Command                 | What it does                                                                                                                        |
| ----------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| `npm run check`         | **The definition of done**: typecheck (3 projects + Effect diagnostics) → lint → test → build. Also the pre-commit hook and CI      |
| `npm run test:watch`    | Vitest in watch mode                                                                                                                |
| `npm run lint:fix`      | Biome format and safe fixes                                                                                                         |
| `npm run seed`          | Upload every PDF under `data/` to the deployment in `.env.local` (`npm run seed -- KFU` for a subset)                               |
| `npm run eval`          | Golden questions through the real chat endpoint. Costs OpenAI calls; run it after changing the prompt, tools, retrieval or chunking |
| `npm run eval:overview` | Golden overview facts against the stored overview (`-- --generate` regenerates it first)                                            |
| `npx convex codegen`    | Regenerate `convex/_generated` after changing endpoint signatures (`npx convex dev` does it too)                                    |
| `npx convex logs`       | Server logs, including `Effect.log*` output                                                                                         |

`npm run check` must pass before a change is done. Never make it pass by weakening configuration
(`@ts-ignore`, rule overrides, `any`); if a rule seems wrong, raise it. [AGENTS.md](../AGENTS.md) lists the
rules.

### Keeping docs in step

Code files carry **no comments** ([ADR 0001](adr/0001-no-comments-in-code.md); `npm run lint:comments`
enforces it). The knowledge lives in three places instead, and `npm run lint:docs` checks that they keep
naming files and symbols that exist:

- [modules.md](modules.md): what each module promises. Update it when you add, rename or change a module.
- [adr/](adr/README.md): why. Write a new ADR when you choose a library, change an invariant several files
  rely on, or pick between approaches a reviewer could question. The index explains when and how.
- [GLOSSARY.md](GLOSSARY.md): domain terms.

### Your first hour

1. Run `npm run check` and see it pass.
2. Run the app, seed it, ask "Vilka viten gäller vid försening?" and click a citation chip.
3. Open [convex/schema.ts](../convex/schema.ts): every table, index and the vector index. It's the best map
   of the data.
4. Read [src/server/ingest/Ingest.ts](../src/server/ingest/Ingest.ts) and
   [src/server/chat/ChatAgent.ts](../src/server/chat/ChatAgent.ts) with [Part 4](#part-4-the-three-flows)
   beside them.
5. Run one test file in watch mode, such as `npx vitest src/server/chat/ChatAgent.test.ts`, break an
   assertion and watch it fail.

---

## Part 3: Primers

### TypeScript: just enough to read this code

TypeScript is JavaScript plus types that are checked at compile time and erased at runtime.

| You'll see                           | It means                                                                                             |
| ------------------------------------ | ---------------------------------------------------------------------------------------------------- |
| `const x: string = …`                | `x` has type `string`                                                                                |
| `(a: number) => string`              | a function type                                                                                      |
| `'queued' \| 'done'`                 | a union: one of these exact strings                                                                  |
| `string \| null`                     | may be null; the compiler forces you to check before use                                             |
| `interface X { readonly a: number }` | an object shape; `readonly` = can't be reassigned                                                    |
| `ReadonlyArray<T>`, `Map<K, V>`      | generics: a container of `T`                                                                         |
| `Effect.Effect<A, E, R>`             | a generic with three type parameters (explained below)                                               |
| `import type { X }`                  | import only the type, nothing at runtime                                                             |
| `` `${a}:${b}` ``                    | template string (string interpolation)                                                               |
| `x ?? y`, `x?.y`                     | "x unless null/undefined, else y"; "x.y unless x is null/undefined"                                  |
| `{ ...a, b: 1 }`, `[...xs]`          | spread: copy an object/array, optionally overriding fields                                           |
| `as const`                           | "treat this literal as its exact value" (e.g. `{ ok: false }` keeps the type `false`, not `boolean`) |
| `function* () { … yield* x }`        | a generator function. Effect uses it like `async`/`await`: read `yield*` as `await`                  |
| `class X extends Y<…>()('key') {}`   | Effect's way to declare a service or error type (see below)                                          |

Run-time checking is a separate concern: types vanish at run time, so data from outside (HTTP, the LLM,
the database) is validated with **Schema** (Effect's validation library).

### Effect: the five ideas used here

Effect is a library for writing programs as values: you build a description of what to do, and a runtime
runs it. In return you get typed errors, dependency injection, retries, concurrency and tracing in one model.
This repo uses **Effect 4**, and most Effect examples online are for v3, with different names. Check APIs in
`node_modules/effect/ai-docs/src` and the `.d.ts` files, as [AGENTS.md](../AGENTS.md) describes.

**1. `Effect<A, E, R>`: a program, not a result.** It succeeds with `A`, can fail with `E`, and needs
services `R` before it can run. Compare a `Promise<A>`, which is already running and whose error type is
unknown. Here the error and the dependencies are **in the type**, so the compiler knows that
`ChatAgent.answer` may fail with `LanguageModelError | ToolStepLimitExceeded` and nothing else.

**2. Generators read like async/await.**

```ts
const answer = Effect.gen(function* () {
  const documents = yield* store.list        // like: await store.list()
  const text = yield* model.generate(…)      // a failure here stops the program, typed
  return text
})
```

`Effect.fn('ChatAgent.answer')(function* (…) { … })` is the same with a name, which also opens a
**tracing span** (the name shows up in logs and traces).

**3. Services and Layers: dependency injection.** A service is an interface with a unique key:

```ts
export class Retriever extends Context.Service<Retriever, {
  search(query: string): Effect.Effect<ReadonlyArray<SearchHit>, EmbeddingError>
}>()('ffu-analyzer-ts/server/retrieval/Retriever') {
  static readonly layer = …        // the real one: Convex vector search + OpenAI embeddings
  static readonly layerMemory = …  // a fake one for tests: word overlap in memory
}
```

A **Layer** is a recipe that builds a service from other services. Code asks for a service with
`yield* Retriever` and never knows which implementation it got. The app wires real Layers at the
**edge** (the Convex endpoint files), and tests wire fakes. That's why the agent, ingestion and the UI
can be tested with no network.

**4. Two kinds of failure.**

- **Failures (`E`)**: expected, typed, part of the contract, e.g. `DocumentNotFound`. Declared as
  `class X extends Schema.TaggedError<X>()('X', { …fields })`. The `_tag` field lets you match them.
- **Defects**: bugs and infrastructure crashes, not in the type. `Effect.promise(() => …)` turns a
  rejected promise into a defect. `Effect.tryPromise({ try, catch })` turns it into a typed failure.
  The codebase uses `Effect.promise` for database calls (a failed database call is an infrastructure
  problem) and typed errors for things a user can understand.

**5. Schema: types that also exist at run time.** `Schema.Struct({ page: Schema.Number, text: Schema.String })`
gives you both a TypeScript type and a validator/encoder. It's used for the LLM's tool arguments, error
transport to the browser, UI messages, and so on.

Smaller things you'll meet: `Schedule` (retry policies), `Effect.forEach(xs, f, { concurrency: 2 })`
(bounded parallelism), `Option` (a value or nothing), `Exit` / `Cause` (the outcome of a run, success or
the full failure detail), `Ref` (a mutable cell), `Stream` (async sequences).

### Convex: a backend where the database and functions live together

Convex is a hosted backend: a document database, file storage, a scheduler, and your TypeScript functions
running next to the data. Three function kinds matter, and the code is shaped by their rules:

| Kind         | Can do                                                                     | Can't do                    | Used for                                        |
| ------------ | -------------------------------------------------------------------------- | --------------------------- | ----------------------------------------------- |
| **query**    | read the database; **reactive**: clients that subscribe get pushed updates | write, call external APIs   | document list, ingest progress, thread messages |
| **mutation** | read + write the database, in one **transaction**; schedule functions      | call external APIs          | start a job, save pages/chunks, store messages  |
| **action**   | call anything (OpenAI, PDF parsing), **vector search**, file storage       | touch the database directly | ingest one file, answer a question              |

An action reaches the database by calling a query or mutation (`ctx.runQuery(internal.documents.search, …)`).
`internal.*` functions can only be called from the server, `api.*` ones from the browser too.
`'use node'` at the top of a file makes its actions run in Node.js (needed for the OpenAI SDK and PDF
parsing).

Other Convex features used: **indexes** (`by_job`, `by_document_page`) for fast filtered queries, a
**vector index** and a **full-text search index** on `chunks`, **file storage** for the PDFs, and the
**scheduler** (`ctx.scheduler.runAfter(0, …)`) for background work.

Why Convex suits this app: live progress and live chat come for free from reactive queries; background
processing that survives a closed tab is one `scheduler.runAfter`; vector search and text search are built
in, so there's no separate vector database. The costs: its function-type rules shape the code (retrieval is
split between an action and a query), and there are write-rate limits to work around.

### How Effect and Convex meet

Every endpoint in `convex/` hands an Effect program to a **runner**
([src/server/convex/run.ts](../src/server/convex/run.ts)):

```ts
// convex/chat.ts
export const ask = action({
  args: { threadId: v.union(v.string(), v.null()), message: v.string() }, // Convex validates input
  handler: (ctx, input) =>
    runAction(
      ctx,
      Conversation.use((c) => c.ask(input)),
      ConversationLive,
    ),
})
```

The runner:

1. provides the Convex `ctx` as a service (`QueryCtx` / `MutationCtx` / `ActionCtx`, see `ConvexCtx.ts`),
2. for actions, builds the Layer stack (`ConversationLive` = Conversation ← ChatAgent ← Retriever ←
   Embeddings ← OpenAI ...) for this invocation,
3. runs the program and translates the outcome: a value is returned; a typed `AppError` is thrown as a
   `ConvexError` whose data the browser decodes back into the **same typed error**; a defect is logged
   and replaced by a generic `InternalError`, so server internals never leak (`exitToConvex` in `run.ts`).

Business logic lives in `src/server` and `src/domain`, so it doesn't depend on Convex and can be tested in
memory. `convex/` only adapts, and a change that puts logic there won't pass review.

---

## Part 4: The three flows

### Flow A: Ingestion (PDF → pages → chunks → embeddings)

```mermaid
sequenceDiagram
  participant B as Browser (NewProject)
  participant M as Mutation ingestJobs.start
  participant A as Action ingest.processFile (one per file)
  participant O as OpenAI embeddings
  participant D as Convex DB / storage

  B->>D: upload each PDF to storage (6 in parallel)
  B->>M: start({ files: [{ filename, storageId }] })
  M->>D: insert ingestJobs row (this becomes the current job)
  M->>D: insert one ingestFiles row per file (status queued)
  M->>A: scheduler.runAfter(0) per file, plus cleanupStale
  Note over B,D: Browser now only watches ingestJobs.progress (live query)
  A->>D: findFile: still the current job?
  A->>D: read PDF bytes from storage
  A->>A: extract text per page (unpdf), normalize
  A->>A: chunk within pages (≤1800 chars, 200 overlap)
  A->>O: embed chunks (batches of 96, 2 concurrent, retry)
  A->>D: create document, addPages (50/batch), addChunks (20/batch)
  A->>D: setFileStatus done | failed (with a reason)
```

**Read the code in this order:**

1. **Upload and start**: [src/web/ingest/components/NewProject.ts](../src/web/ingest/components/NewProject.ts),
   `UploadFfu`. The browser gets a one-time upload URL per file (`documents.generateUploadUrl`), POSTs
   the bytes to Convex storage, then calls `ingestJobs.start` with the storage ids. Only PDFs are kept
   (`isPdf`).

2. **Start the job**: [src/server/ingest/IngestQueries.ts](../src/server/ingest/IngestQueries.ts)
   `startJob`. One transaction inserts the job, one `ingestFiles` row per file, and schedules
   one `processFile` action per file. One action per file means files are processed in parallel, a slow
   or broken file doesn't block the others, each action stays well under Convex's action time limit, and
   processing continues if the user closes the tab.

3. **Process one file**: [src/server/ingest/Ingest.ts](../src/server/ingest/Ingest.ts). The heart of
   ingestion, short enough to read in full:

   ```ts
   const pipeline = Effect.fn('Ingest.pipeline')(function* (file: IngestFile) {
     const bytes = yield* store.readUpload(file.upload)
     const pages = (yield* pdfText.extractPages({ filename: file.filename, bytes }))
       .map(({ page, text }) => ({ page, text: normalizeText(text) }))
     const chunks = chunkPages(pages)
     const vectors = yield* embeddings.embedAll(chunks.map((chunk) => chunk.text))
     return yield* store.save({ jobId, file, ref: parseFilename(file.filename), pages,
                                chunks: chunks.map((chunk, i) => ({ ...chunk, embedding: vectors[i] ?? [] })) })
   })
   ```

   `processFile` wraps it: skip if the job was replaced, mark the file `processing`, run the
   pipeline, and record `done` or `failed` with a human-readable reason. Note the signature:
   `processFile(fileId): Effect<void>`, with **no error type**. Per-file problems are _data for the UI_
   (a red line in the sidebar), not exceptions that abort the batch, so one bad file never stops the rest.

4. **Page extraction**: [src/server/ingest/PdfText.ts](../src/server/ingest/PdfText.ts). `unpdf` with
   `mergePages: false` gives one string per page, numbered from 1. **Pages are the unit of truth**
   because citations point to pages and the viewer opens pages. Pages without a text layer (drawings,
   scans) are stored empty; there's no OCR yet.

5. **Filename → revision metadata**: [src/domain/FfuDocument.ts](../src/domain/FfuDocument.ts)
   `parseFilename`. A pure function, tested on real filenames:

   | Filename                                                              | kind         | code    | revisedOn    |
   | --------------------------------------------------------------------- | ------------ | ------- | ------------ |
   | `09.1 AF Ekalunds Industriområde.pdf`                                 | `section`    | `09.1`  | `null`       |
   | `10.1 - Ej prissatt mängdbeskrivning Mark och VA rev. 2025-05-13.pdf` | `section`    | `10.1`  | `2025-05-13` |
   | `KFU 2 Ändrings PM 2025-05-21.pdf`                                    | `changeMemo` | `KFU 2` | `2025-05-21` |
   | `Eka 3-3 3-6 Dispens odlingsröse.pdf`                                 | `other`      | `null`  | `null`       |

   `revisionKey` groups revisions of the same document, and `latestRevisions` keeps the newest of
   each group. Each `DocumentSummary` carries `isLatest`, computed on read
   (`DocumentQueries.currentDocuments`). macOS hands out filenames in decomposed Unicode (`a` + `¨`
   instead of `ä`), so names are normalized to NFC first; keep that in mind whenever you compare filenames.

6. **Chunking**: [src/domain/Chunking.ts](../src/domain/Chunking.ts). Pure and tested.
   - `normalizeText` collapses PDF extraction noise (runs of spaces, extra blank lines).
   - `chunkPage` splits a page into paragraphs, splits any paragraph that's too long at sentence, then word,
     boundaries, and packs paragraphs into chunks of **≤ 1800 characters**, each new chunk starting with up to
     **200 characters of overlap** from the previous one, so a sentence cut at a boundary can still be found.
   - **Chunks never cross a page boundary** ([ADR 0007](adr/0007-page-bounded-chunks.md)): every search hit,
     and every citation built from it, points at exactly one page. A table spanning two pages becomes two
     chunks; the agent reads neighbouring pages with `read_pages`.
   - `ordinal` numbers chunks within the document.

7. **Embeddings**: [src/server/ai/Embeddings.ts](../src/server/ai/Embeddings.ts). Wraps Effect AI's
   `EmbeddingModel` (OpenAI `text-embedding-3-small`, 1536 dimensions, `src/server/ai/OpenAi.ts`) with
   ingestion's policies: **96 texts per request, 2 requests at a time, retry** with capped, jittered,
   exponential backoff, at most 5 retries and **only for retryable errors** (rate limits, network), in
   `embedBatch`. With ~28 files ingesting in parallel, this keeps the job alive under OpenAI rate limits.

8. **Saving**: [src/server/documents/DocumentStore.ts](../src/server/documents/DocumentStore.ts) `save`
   and [DocumentQueries.ts](../src/server/documents/DocumentQueries.ts) `createDocument`,
   `addPages`, `addChunks`. Actions can't write to the database directly, so they call mutations in small
   batches (50 pages, 20 chunks; a chunk carries ~12 KB of embedding). If a write fails partway, the
   partial document is removed again (`removeDocument`). Every mutation first checks **"is this still the
   current job?"** and refuses otherwise (see [job scoping](#job-scoping-replacing-a-project-safely)).

For scale: the reference FFU is 28 files, 566 pages and 710 chunks, with superseded revisions of 6.3 and 10.1.

### Flow B: Retrieval (question → relevant pages)

Retrieval is **hybrid**: two searches run and their rankings are merged
([ADR 0008](adr/0008-hybrid-retrieval-rrf.md)).

- **Vector search** finds passages with similar _meaning_ ("when must the work be done" ≈
  "färdigställandetid").
- **Full-text search** finds _exact terms_ that embeddings blur: AMA codes like `AFC.47`, document
  numbers, Swedish compound words like `sysselsättningskrav`.

```mermaid
sequenceDiagram
  participant T as search_documents tool (in the agent's action)
  participant R as Retriever.search
  participant O as OpenAI embeddings
  participant V as Convex vector index
  participant Q as Query documents.search

  T->>R: search("färdigställandetid")
  R->>Q: currentJobId
  R->>O: embed the query
  R->>V: vectorSearch chunks, top 24, filter jobId
  R->>Q: search(query, vectorHits, limit 8)
  Q->>Q: full-text search chunks, top 24, filter jobId
  Q->>Q: fuseRankings([vectorHits, keywordHits])  (RRF)
  Q-->>T: 8 hits: documentId, filename, page, isLatest, text
```

1. [src/server/retrieval/Retriever.ts](../src/server/retrieval/Retriever.ts) `search`. The search is split
   across an action and a query because of Convex's rules: **vector search is only available in actions**,
   and full-text search is a database query, which an action can't run directly. So the action embeds the
   query and runs the vector search, then passes the vector hit ids to a query that runs the text search
   and fuses.

2. [src/server/documents/DocumentQueries.ts](../src/server/documents/DocumentQueries.ts) `searchChunks`:
   text search over the current job's chunks, fusion, then the top 8 become `SearchHit`s (`documentId`,
   `filename`, `page`, `isLatest`, `text`).

3. [src/domain/Retrieval.ts](../src/domain/Retrieval.ts) `fuseRankings`: **Reciprocal Rank Fusion**:

   ```ts
   score(id) = Σ over lists containing id of 1 / (k + rank)     // k = 60, rank starts at 1
   ```

   The two searches produce scores on incomparable scales (cosine similarity vs. full-text relevance). RRF
   uses only **ranks**, so there's nothing to normalize or tune. A chunk that appears in both lists beats one
   that is top in just one. `k = 60` is the standard constant from the original paper. Ties keep first-seen
   order, so results are deterministic and testable.

Superseded documents are **not filtered out** of search. Each hit carries `isLatest`, and the system prompt
marks superseded documents: questions like "what changed in 10.1?" need both versions
([ADR 0010](adr/0010-revisions-from-filenames.md)).

### Flow C: The agent, feeding the LLM, and citations

Files: [src/server/chat/Conversation.ts](../src/server/chat/Conversation.ts) (persistence around a question)
and [src/server/chat/ChatAgent.ts](../src/server/chat/ChatAgent.ts) (the agent itself). The reasoning behind
this design is in [ADR 0009](adr/0009-tool-agent-verified-citations.md) and [DEEP-DIVE.md](DEEP-DIVE.md).

```mermaid
sequenceDiagram
  participant B as Browser (ChatPanel)
  participant C as Action chat.ask → Conversation.ask
  participant DB as threads / messages
  participant G as ChatAgent.answer
  participant L as LLM (gpt-5.4)
  participant Tools as search_documents / read_pages

  B->>C: ask({ threadId | null, message })
  C->>DB: addQuestion (creates thread if null)
  Note over B,DB: The question appears at once via the live messages query
  C->>DB: historyBefore(question): earlier turns, read on the server
  C->>G: answer({ message, history })
  G->>L: system prompt (rules + document list) + history + question, tools
  loop up to 10 steps
    L-->>G: tool calls
    G->>Tools: run them (Effect AI executes the handlers)
    Tools-->>G: results appended to the session history
    G->>L: continue
  end
  L-->>G: final text with [[documentId:page]] markers
  G->>G: resolveCitations(text, pages the tools returned)
  G-->>C: { text with [n], citations[] }
  C->>DB: addAnswer
  Note over B,DB: The answer appears via the live query. On any failure the question is deleted again.
```

#### 1. What the model receives

`ChatAgent.answer` builds a chat session:

```ts
Chat.fromPrompt([
  { role: 'system', content: systemPrompt(documents) },
  ...history, // earlier turns of this thread, from the database
  { role: 'user', content: message },
])
```

The **system prompt** (`systemPrompt`) has two parts:

- **Rules**, each one there for a reason:
  - "Answer only from the documents … never rely on memory." Grounding.
  - "Cite as `[[<document id>:<page>]]` … only cite pages a tool returned." A format that is easy to parse
    and to verify.
  - "Change memos amend earlier documents … prefer the latest revision … say so when sources conflict."
    Revision awareness.
  - "Search results are short excerpts … before stating a date, amount or requirement, and before saying the
    documents lack something, read the full page(s)." Added after an eval failure: the agent once claimed
    "no exact completion date" from an excerpt that stopped just before it.
  - "If the documents do not answer, say so plainly." The eval set includes one unanswerable question.
  - Answer in the question's language.
- **The document list**: one line per document, for example
  `k57…: 10.1 - Ej prissatt mängdbeskrivning Mark och VA.pdf (127 pages, SUPERSEDED by a newer revision)`.
  It gives the model the ids it needs for `read_pages`, the page counts (so it doesn't ask for page 90 of
  a 40-page document), revision dates and superseded flags, and tells it which documents exist without
  searching.

The model never receives whole documents. It pulls in only what it asks for, which keeps the context small
and every fact traceable to a page. **Changing the prompt changes answer quality: run `npm run eval`
before and after.**

#### 2. The tools

Declared with Effect AI's `Tool.make` (`SearchDocuments`, `ReadPages`). Each tool has a Schema for its
parameters (the LLM's arguments are **validated** before the handler runs), a Schema for success, and a
failure type:

| Tool               | Parameters                               | Returns                                             | Handler                                          |
| ------------------ | ---------------------------------------- | --------------------------------------------------- | ------------------------------------------------ |
| `search_documents` | `query` (in Swedish when possible)       | up to 8 hits: id, filename, page, isLatest, excerpt | `retriever.search(query)`                        |
| `read_pages`       | `document_id`, `first_page`, `last_page` | the pages' full text, filename, pageCount           | `store.readPages(...)`, **clamped to ≤ 6 pages** |

- `failureMode: 'return'`: if the model asks for a document id that doesn't exist, the `DocumentNotFound`
  error goes **back to the model as the tool result**, so it can correct itself, instead of failing the whole
  answer.
- `read_pages` clamps the range in `FfuToolkitLayer` (`first ≥ 1`, at most 6 pages), so one tool result
  can't flood the context window, however the model phrases the call.
- The tool descriptions teach search strategy: "search several times with different wording (Swedish terms,
  AMA/BSAB codes, section names)".

#### 3. The loop

```ts
const run = newRun()
yield* session.streamText({ prompt: [], toolkit, maxSteps: MAX_TOOL_STEPS }).pipe(   // MAX_TOOL_STEPS = 10
  Stream.runForEach((part) => (followPart(run, part, documents) ? onProgress(draftOf(run)) : Effect.void)),
)
if (run.lastRoundCalledTools) return yield* new ToolStepLimitExceeded({ steps: MAX_TOOL_STEPS })
const answer = resolveCitations(run.text, seenPages(yield* Ref.get(session.history)))
```

Each round is one streamed model call. When a round ends in tool calls, Effect AI runs the handlers, appends
the calls and their results to the session history and starts the next round, up to `maxSteps`. When a round
ends in plain text, that's the answer. The step limit turns a model that never stops searching into a typed
error the user sees, not a hang.

While the stream runs, `followPart` keeps the user posted through `onProgress`: each tool call becomes a step
line (`describeToolCall`: "Searching for “viten”", "Reading AF Del 2, pages 4–5"), and each text delta
updates the draft answer, its citations resolved against the pages returned so far
(`resolvePartialCitations`). `Conversation` saves these drafts to the thread, throttled, and the browser
shows them live ([ADR 0015](adr/0015-streaming-answers-through-drafts.md)).

Provider errors (`AiError`) are mapped to the app's `LanguageModelError` at the boundary
(`Effect.catchTag('AiError', …)` in `answer`), so nothing OpenAI-specific leaks past this file.

#### 4. Citations you can trust: `seenPages` and `resolveCitations`

**The model can't invent a source that reaches the user.**

- `seenPages` in [ChatAgent.ts](../src/server/chat/ChatAgent.ts) walks the session transcript and collects
  every `(documentId, page)` that a tool **actually returned** in this answer: each search hit's page, and
  each page `read_pages` returned. The results are decoded with Schema, not trusted blindly.
- `resolveCitations` in [src/domain/Citations.ts](../src/domain/Citations.ts) rewrites the answer:
  - `[[k57abc:27]]` for a seen page → `[1]`, and adds `{ n: 1, documentId, filename, page: 27 }` to the list,
  - the same page cited again → the same number,
  - a marker for a page no tool returned → **removed** and counted in `dropped` (logged as a warning),
  - tidies the space a removed marker leaves before punctuation.

The browser turns `[n]` into chip buttons ([AnswerView.ts](../src/web/chat/components/AnswerView.ts)) that
open the PDF viewer at that page. The answer itself is rendered as Markdown through a parser **without raw
HTML**, because model output is untrusted text.

#### 5. Conversations and history

[Conversation.ts](../src/server/chat/Conversation.ts) `ask`:

1. Store the question (`addQuestion`; creates a thread for the current job when `threadId` is null).
2. Read the history **on the server** (`historyBefore`) rather than accepting it from the browser, so a client
   can't inject a fake earlier turn.
3. Answer and store the answer.
4. `Effect.onError(() => threads.deleteMessage(question.messageId))`: if anything fails, the question is
   removed again, so the thread never shows an unanswered question. The browser puts the question back in the
   input box with the error.

History is passed as plain text turns (`role` + `content`, already resolved to `[n]` form). Tool results
from earlier turns are not replayed, so a follow-up question that needs a citation triggers fresh tool calls.
That keeps each turn's verification honest.

#### 6. The project overview

When the last file of an upload finishes, `startWhenIngested` ([OverviewQueries.ts](../src/server/overview/OverviewQueries.ts))
schedules one action per overview section. Each reads the pages `sectionSources` picks by document role
([DocumentRoles.ts](../src/domain/DocumentRoles.ts)), asks the model for the section's Schema with
`generateObject`, and keeps only facts whose quote `verifySource` finds on the cited page
([Overview.ts](../src/domain/Overview.ts), [ADR 0016](adr/0016-project-overview-from-verified-extraction.md)).
The Overview tab reads the result live and can regenerate a section.

The quantities section works differently ([ADR 0017](adr/0017-quantities-parsed-grouped-by-the-model-counted-by-code.md)):
[QuantityItems.ts](../src/domain/QuantityItems.ts) parses the quantity lists line by line, and the model only
groups item ids into materials; [Quantities.ts](../src/domain/Quantities.ts) adds the quantities up. A model
never writes a number there.

Which conversations a browser has had is kept in that browser only (`localStorage`, cleared when a new project
is opened; [ADR 0012](adr/0012-conversations-without-sign-in.md)). There is no sign-in yet.

---

## Part 5: Cross-cutting design

### Typed errors end to end

```
server: Effect fails with DocumentNotFound   (Schema.TaggedError in src/domain/Errors.ts)
  → run.ts encodes it with Schema into ConvexError data
  → browser: backend/Convex.ts toAppError decodes it back to DocumentNotFound
  → UI: describeAppError(error) → "Document … was not found."
```

All errors that may cross the boundary are listed in one union, `AppError`
([src/domain/Errors.ts](../src/domain/Errors.ts)), and `describeAppError` is a `switch` over its `_tag`.
Add a new error and the compiler points at every place that must handle it. Anything unexpected becomes
`InternalError`, logged in full on the server and shown generically to the user.

One Convex-specific subtlety: when an **action** calls a **mutation** that throws, the action only sees an
untyped exception. So internal mutations return refusals **as data**, `{ ok: false, reason: 'NoDocuments' }`,
and the action-side service turns that into a typed error
([ChatThreads.ts](../src/server/chat/ChatThreads.ts) `addQuestion`, [ThreadQueries.ts](../src/server/chat/ThreadQueries.ts)).

### Job scoping: replacing a project safely

Uploading a new FFU while the old one is still ingesting, or while someone is chatting, is a real race. The
rule ([ADR 0005](adr/0005-job-scoped-data.md)): **every row belongs to an `ingestJobs` row, and only the newest
job is visible.** Keep this invariant in every new query and mutation.

- Starting a job makes all older data invisible **at once**: every query filters by `currentJob`
  (`DocumentQueries.currentJob` = newest `ingestJobs` row).
- Late writes for a replaced job are refused: `findFile` returns nothing, `createDocument` returns null,
  `addPages`/`addChunks` return false. `DocumentStore.save` then cleans up what it wrote and returns `None`.
  Nothing from an old job can leak into the new one.
- Old data is deleted **in the background in small batches**: `cleanupStale` deletes up to 100 rows per
  mutation and reschedules itself until nothing is left
  ([IngestQueries.ts](../src/server/ingest/IngestQueries.ts) `cleanupStale` and `cleanupStaleBatch`). A
  Convex mutation has limits on how much it can read and write, and 700 chunks × 12 KB of embeddings
  exceeds them.
- Threads belong to a job too: an old conversation's citations would point at deleted documents, so they go
  with it (`ThreadNotFound` → the UI starts a new conversation).

### Write-rate limits

28 parallel actions writing embeddings exceed a Convex deployment's write rate, and Convex rejects instead
of queueing. [src/server/convex/writeRetry.ts](../src/server/convex/writeRetry.ts) wraps action→mutation
calls: rate-limit rejections are retried (exponential 250 ms, capped at 8 s, jittered, up to 12 times);
any other rejection stays a defect. The same pattern with different numbers protects the OpenAI embedding
calls. Retry policies are declarative `Schedule` values, not hand-written loops with `setTimeout`. New
action code that writes in a loop should go through `withWriteRetry` and keep batches small.

### The browser: Effect UI in one page

The UI uses Effect UI, an Elm-style architecture (if you know Redux or Elm, it's the same idea;
[ADR 0011](adr/0011-effect-ui-browser.md)):

- **Model**: the component's state, a Schema (`ChatPanel`: `draft`, `threadId`, `asking`, `error`, …).
- **Messages**: past-tense facts, a Schema union (`SubmittedQuestion`, `SucceededAsk`, `FailedAsk`).
- **update(model, message) → new model** plus, optionally, a **Command** to run. A pure function, easy to test.
- **view(model) → HTML**, also pure.
- **Commands** are the only place for I/O (`AskQuestion` calls `convex.action(api.chat.ask, …)` and maps
  the result to `SucceededAsk` or `FailedAsk`).
- **Queries** are live data: `LiveThread` and `LiveIngestProgress` wrap `convex.watch(...)`
  (a Convex subscription as an Effect `Stream`), so new messages, the answer being written and progress
  appear without polling.

Follow a question through [ChatPanel.ts](../src/web/chat/components/ChatPanel.ts) (its messages are in
[ChatPanelMessage.ts](../src/web/chat/components/ChatPanelMessage.ts), its view in
[ChatView.ts](../src/web/chat/components/ChatView.ts)): `SubmittedQuestion` sets `asking`
(the question shows immediately) and, in a new conversation, starts a thread (`StartThread`) → `AskQuestion` → the
server stores the question, then saves a draft as
the agent searches, reads and writes → the live `thread` query shows each step and the text as it grows → the
stored answer replaces the draft in the same update, and `LoadedThread` clears `asking`. `App.ts` owns the
shared layout state (which PDF page the viewer shows, whether the sidebar is out); panels report events such
as `OpenedCitation` upward. `main.ts` provides the platform Layers (the Convex client, HTTP, `localStorage`
for the per-browser conversation history).

Before writing UI code, read `node_modules/effect/ai-docs/src/90_ui/01_basics/LLMS.md` and
`02_composition/LLMS.md`; [AGENTS.md](../AGENTS.md) summarizes the conventions.

### Guardrails

`npm run check` = typecheck (three projects, plus Effect's language-service diagnostics as errors) → lint
(Biome including the import boundaries and size limits of 60 lines per function and 300 per file, no comments
in code, docs references) → tests →
build. It runs as a pre-commit hook and in CI ([ADR 0014](adr/0014-mechanical-guardrails.md)). The Effect
diagnostics catch things like an Effect that's created but never run, `JSON.parse` on untrusted data,
`Date.now`, `process.env`. [AGENTS.md](../AGENTS.md) documents all conventions, so people and AI coding
agents work to the same definition of done.

---

## Part 6: Testing and evals

### Unit and integration tests (no network)

Every I/O service has an in-memory twin, so tests compose real logic with fake edges:

```ts
// src/server/chat/ChatAgent.test.ts
const testLayer = (script) =>
  ChatAgent.layer.pipe(
    // the real agent
    Layer.provideMerge(ScriptedLanguageModel.layer(script)), // a fake LLM that replays scripted turns
    Layer.provide(Retriever.layerMemory), // word-overlap search
    Layer.provideMerge(DocumentStore.layerMemory({ documents })),
  )
```

`ScriptedLanguageModel` ([src/server/ai/ScriptedLanguageModel.ts](../src/server/ai/ScriptedLanguageModel.ts))
replays turns like "call `search_documents` with `{ query: 'sysselsättningskrav' }`", then "answer with
`[[doc-1:2]]`", and records every prompt it received. That makes it possible to test, deterministically:

- the system prompt lists documents and marks superseded ones,
- the search → cite flow produces `[1]` with the right source,
- citations of pages no tool returned are dropped,
- `read_pages` is clamped to 6 pages,
- the step limit triggers `ToolStepLimitExceeded`,
- a provider failure becomes `LanguageModelError`.

Other notable tests: `FfuDocument.test.ts` (table tests on real FFU filenames plus property tests),
`Chunking.test.ts` (chunks never cross pages, respect the size limit), `Ingest.test.ts` (a failed extraction
is recorded as data on its file; a replaced job discards its work), `writeRetry.test.ts` (retries using a
virtual clock, so no real waiting), and UI Stories and Scenes (`ChatPanel.story.test.ts` drives `update` with
messages; Scenes check what the view renders). The full list of fakes is in [AGENTS.md](../AGENTS.md#tests).

### Evals: measuring answer quality against the real pipeline

Unit tests prove the wiring; **evals** measure whether the answers are right
([ADR 0013](adr/0013-golden-question-evals.md)).

- [evals/cases.ts](../evals/cases.ts): 10 questions checked by hand against the PDFs. Each names the
  expected **file and page** and a few **fact patterns** (regexes such as `/250/` for a turnover
  requirement). One question is unanswerable and must be declined.
- [evals/score.ts](../evals/score.ts): deterministic scoring, itself unit-tested. **pageHit** (some
  citation is an expected page), **fileHit**, **factRecall**; pass = page hit and all facts present.
- [scripts/eval.ts](../scripts/eval.ts): `npm run eval` runs every case through the **real** `chat:ask`
  endpoint (3 at a time) and refuses the results if the FFU changed mid-run. Reports go to
  `evals/results/`, which is gitignored because they contain answers.

The current baseline is 10/10 with a 100% page hit and fact recall; compare against the latest result noted in
[PLAN.md](PLAN.md). Ten cases catch regressions but are a small sample. When you fix a wrong answer, add a case
for it: question, expected file and page, short fact patterns (never quoted passages from the documents).

The overview has its own golden facts ([evals/overview.ts](../evals/overview.ts)): `npm run eval:overview`
scores the stored overview, `-- --generate` makes a fresh one first. Run it after changing the extraction
prompts, the section sources or the verification.

---

## Part 7: Making common changes

**Add a failure the user should see.** Add a `Schema.TaggedError` to
[src/domain/Errors.ts](../src/domain/Errors.ts), include it in `AppError`, and add its line to
`describeAppError`. The compiler then shows every place that must handle it. Failures cross from server to
browser with no further work.

**Add or change an endpoint.** Declare it in `convex/` with `v` validators and delegate to an Effect program
in `src/server` through `runQuery` / `runMutation` / `runAction` from
[src/server/convex/run.ts](../src/server/convex/run.ts). Keep logic out of `convex/`. Annotate an action
handler's return type, and run `npx convex codegen` (or keep `npx convex dev` running) after changing a
signature. An internal mutation called from an action returns refusals as data, not by throwing.

**Change the schema.** Edit [convex/schema.ts](../convex/schema.ts). Store plain data (`null`, not `undefined`
or `Option`), reference rows with `Id<'table'>`, scope ingestion data to an `ingestJobs` row, and remember
the 1 MiB document limit (large text goes to file storage).

**Give the agent a new tool.** Add a `Tool.make` with Schemas for parameters and success to
[ChatAgent.ts](../src/server/chat/ChatAgent.ts), add it to `FfuToolkit`, implement its handler in
`FfuToolkitLayer`, and decide whether its results make pages citable (`seenPages`). Bound what it returns, as
`read_pages` does. Test it with `ScriptedLanguageModel`, then run `npm run eval`.

**Change retrieval, chunking or the prompt.** Pure parts (`src/domain/Chunking.ts`,
`src/domain/Retrieval.ts`) have table tests; extend them. Then run `npm run eval` before and after, and record
the result in [PLAN.md](PLAN.md). Re-ingest (`npm run seed`) after a chunking change, since stored chunks
don't change by themselves.

**Add a UI component.** Follow the Effect UI structure in `src/web` (feature folders with `components/`,
live data in `queries/`). Put I/O in a `Command.Service` in the component's file, provide its Layers with
`Component.provide`, and export a `…NoDeps` version for tests. Test `update` with a Story and the view with a
Scene; keep shared state in the nearest common parent (usually `App.ts`).

**Change a decision.** If your change goes against an accepted ADR, write a new ADR that supersedes it, in
the same change. Update [modules.md](modules.md) when a module's contract changes.

---

## Part 8: Known limitations

These are known and visible in the code, and good places to contribute:

- **Superseded revisions are flagged, not down-ranked.** `isLatest` reaches the model and the prompt says to
  prefer the latest, but `fuseRankings` treats old and new revisions equally.
- **Several hits can come from the same page**: results are chunk-level; deduplicating per page would leave
  room for more diverse results among the 8.
- **Excerpts count as "seen"** for citation verification: a page that appeared only as a search excerpt can be
  cited. The prompt requires reading full pages before stating facts, and the evals check the cited page.
- **A citation proves the page was retrieved, not that it supports the claim.** See
  [DEEP-DIVE.md](DEEP-DIVE.md) for the options.
- **Only PDFs are ingested.** Excel files in the package (such as the bid form) are skipped. **Scanned pages
  and drawings** have no text layer and are stored empty; there's no OCR.
- **Swedish text search** is word-based and doesn't split compound words, so `krav` won't find
  `sysselsättningskrav`. Embeddings partly cover this.
- **No Stop button**: an answer being written can't be cancelled; it needs a cancel flag the action checks.
- **One shared project, no authentication in the backend**: the live site sits behind Cloudflare Access, but
  Convex functions don't check who calls them, and anyone who can reach the site can replace the FFU. Project
  management and access control are the README's next steps.
- **Evals are small** (10 cases, regex facts); more cases and an LLM judge for open questions such as
  summaries would make them more telling.

## Constants

| Constant                    | Value                                    | Where                                                                              |
| --------------------------- | ---------------------------------------- | ---------------------------------------------------------------------------------- |
| Chunk size / overlap        | 1800 / 200 chars                         | `src/domain/Chunking.ts`                                                           |
| Embedding model / dims      | text-embedding-3-small / 1536            | `src/server/ai/OpenAi.ts`, `convex/schema.ts`                                      |
| Embedding batch / parallel  | 96 / 2, ≤ 5 retries                      | `src/server/ai/Embeddings.ts`                                                      |
| Chat model                  | `gpt-5.4` (env `OPENAI_MODEL` overrides) | `src/server/ai/OpenAi.ts`                                                          |
| Search candidates / results | 24 per list / 8                          | `src/server/retrieval/Retriever.ts`, `src/server/documents/DocumentQueries.ts`     |
| RRF k                       | 60                                       | `src/domain/Retrieval.ts`                                                          |
| Pages per `read_pages`      | ≤ 6                                      | `src/server/chat/ChatAgent.ts`                                                     |
| Agent steps                 | ≤ 10                                     | `src/server/chat/ChatAgent.ts`                                                     |
| Write batches               | 50 pages, 20 chunks, delete 100          | `src/server/documents/DocumentStore.ts`, `src/server/documents/DocumentQueries.ts` |
| Upload concurrency          | 6 files                                  | `src/web/ingest/components/NewProject.ts`                                          |
