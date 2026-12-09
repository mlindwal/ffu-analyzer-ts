# Plan

Direction: **grounded, revision-aware Q&A with citations** over an FFU package.
Answers cite document + page, superseded revisions are flagged to the model and in the UI, and a small eval set
measures it. Quality over breadth: if time runs short, cut from the bottom of each phase.

## Phase 0: Foundations and guardrails ✅

- [x] git baseline commit (original repo untouched)
- [x] Effect 4.2 (pinned) + `@effect/tsgo` diagnostics as typecheck errors
- [x] Per-environment tsconfigs (server/Node, web/DOM, convex) on a strict base
- [x] Biome: format, lint, layer import boundaries (`noRestrictedImports` overrides)
- [x] Vitest + `@effect/vitest`; reference module `src/domain/FfuDocument.ts` with tests
- [x] `npm run check`, pre-commit hook, GitHub Actions CI
- [x] AGENTS.md / CLAUDE.md
- [x] No comments in code (`npm run lint:comments`); ADRs in `docs/adr/`, module contracts in `docs/modules.md`,
      terms in `docs/GLOSSARY.md`, all kept in step with the code by `npm run lint:docs`
- [x] Stricter Biome: size limits (60 lines per function, 300 per file), no shadowing, nested ternaries, `++`,
      default exports, import cycles or `console`

## Phase 1: Effect backbone ✅

- [x] `src/server/convex/run.ts`: run Effects from query/mutation/action; typed errors → `ConvexError` → decoded in browser
- [x] Services: `DocumentStore`, `PdfText`, `Ingest`, `ChatAgent` (Effect AI `Chat` + `Toolkit`), OpenAI `LanguageModel` layer
- [x] Endpoints: `convex/documents.ts`, `convex/ingest.ts`, `convex/chat.ts` (replace the original `ffu` endpoint file)
- [x] Fixed: document ids by array index → real Convex ids; errors returned as answer text → typed errors;
      unvalidated `JSON.parse` of tool args → Schema'd tool; one failed file aborting processing → per-file report
- [x] Effect UI app (`App`, `IngestPanel`, `ChatPanel`, live documents query); React removed
- [x] LEGACY lists removed
- [x] Verified end-to-end locally: `npx convex run chat:ask` answers via a `read_document` tool call

Known gaps carried forward: no streaming.

## Phase 2: Ingestion ✅

- [x] Per-page extraction → `pages` + `chunks` tables; embeddings with retry `Schedule` + bounded concurrency
- [x] Server-side ingest job with progress (`ingestJobs`/`ingestFiles`), client only uploads (file picker)
- [x] Persist `FfuDocumentRef` (revision metadata) per document; `isLatest` flags superseded revisions
- [x] Job-scoped data: a new job hides the old one at once, `cleanupStale` deletes it in batches
- [x] `npm run seed` uploads `data/` to any deployment; PDFs no longer end up in `dist/`

Verified on the real FFU (local deployment): 28/28 files, 566 pages, 710 chunks; superseded revisions of
6.3 and 10.1 detected; the chat agent cites page numbers. Write-rate rejections under load are retried.

The chat agent still reads whole documents (`read_document`); retrieval over `chunks` is Phase 3.

## Phase 3: Retrieval and grounded chat ✅

- [x] `Retriever`: hybrid search, Convex vector search fused with full-text search (reciprocal rank fusion,
      `src/domain/Retrieval.ts`) over the current job's chunks; hits carry `isLatest`
- [x] Tools `search_documents` and `read_pages` (≤ 6 pages per call) replace whole-document reads; the
      system prompt lists documents with page counts, revision dates and superseded flags, and points at KFU memos
- [x] Citations: the model writes `[[documentId:page]]`; `resolveCitations` keeps only pages a tool returned
      in this conversation (derived from the transcript) and numbers them `[n]` with a source list
- [x] Threads and messages persisted server-side (`threads`, `messages`, scoped to the ingest job); history is
      read on the server, a failed answer removes its question again
- [x] Streaming: each step (searching, reading which pages) and then the text as it is written, with live
      verified chips, through a draft row the thread query carries (ADR 0015)
      Evals after the change: 9/10 at first; the miss was a correct answer the fact pattern didn't accept
      ("0,5 och 2,5"), so the pattern now does. 10/10, answers in 7–12.5 s as before.
- [x] Project overview (ADR 0016): documents get a role from their filename; a project-and-sites section and a
      timeline section, each one structured-output call over the AF and change memos, every fact quoted and
      checked against its page; generated when an upload finishes, regenerated per section from the Overview tab.
      `npm run eval:overview`: 11/11 golden facts (client, contract and payment form, main and both deposit
      sites, bid validity, start, completion, warranty, questions deadline), twice; one unquotable project fact
      dropped per run. A first prompt listed 30 timeline items, half of them routines (meeting cadence, working
      hours); it now asks for the key kinds once each plus at most 8 deliverables.
- [x] Overview: quantities and materials by discipline (ADR 0017). The 10.x lists are parsed without a model
      (255 + 34 items, every one under a code and a discipline); per discipline the model groups item ids into
      materials and the code adds them up. `npm run eval:overview`: 18/18 twice (7 new: item counts, lighting
      columns 121, luminaires 185, kerbs 345 m, concrete pipes 7190 m, asphalt). Found on the way: a drawing's
      page text is only labels, so the deposit 13.6 was dropped as unquotable; quotes may now come from the
      filename. Tests caught two parser bugs on real 10.2 lines (a stray R/O column, a heading swallowing the next).
- [x] Overview: what revisions changed in the quantities (ADR 0018). 10.1 rev. A against the first edition: 20
      quantities in 11 codes, found by code without a model. Checking the document's own revision marks found a
      split it did not mark (DCK.252) and a merged line with an empty unit column (CEB.11222, 18 924); the first
      draft reported that as removed. `npm run eval:overview`: 23/23 (5 new revision cases).
- [ ] Overview: what revisions changed in the prose, penalties and requirements

Verified on the real FFU: answers cite AF, 13.7 and the KFU memos per page; asked whether 10.1's
excavation quantities changed, the agent compared old and revised pages and the change memo.

## Phase 4: UI ✅

- [x] Answers rendered as Markdown (Effect UI's parser, no raw HTML) with `[n]` citation chips and a source list
- [x] Chips and sources open the PDF viewer at the cited page (original PDFs kept per document in storage)
- [x] Document list: change memos first, sections by code, revisions grouped with superseded ones struck through
- [x] Three-column layout (upload + documents · chat · viewer), single column on narrow screens
- [x] Web tests are typechecked (`src/web/tsconfig.test.json`); Scenes cover the chips, list and viewer

Verified in headless Chrome against the local deployment: a question about sysselsättningskrav gave a
Markdown answer with 9 chips; the first opened AF at page 27; no console errors.

## Phase 5: Evals ✅

- [x] 10 golden questions (`evals/cases.ts`), checked by hand against the PDFs: expected file + page and
      short fact patterns; one unanswerable question that must be declined
- [x] Deterministic scoring (`evals/score.ts`, unit-tested): page hit, file hit, fact recall, pass
- [x] `npm run eval` runs them through the real `chat:ask` and refuses results if the FFU changed mid-run
- [ ] LLM-judge correctness: not needed yet, regex facts are unambiguous for these questions

What the evals found and fixed:

- Filenames from macOS are NFD; they never matched NFC strings. Names are now normalized at ingestion.
- The agent once claimed "no exact completion date" from a search excerpt that stopped just before it.
  The prompt now requires reading the full page before stating dates/amounts or that something is missing.
  Before: 29/30 on clean runs. After: 35/35 (5 targeted runs + 2 full runs). Small sample; rerun after changes.
- Picking one file silently replaced the whole FFU (it happened mid-eval). The panel now says so, and the
  button reads "New project" once documents exist.

## Phase 6: Deploy and write-up

- [x] Convex production (EU, `shiny-walrus-8`) seeded with the FFU; evals 10/10 against it
- [x] Frontend on Cloudflare Workers static assets (`npm run deploy:web`):
      https://brick.lindwall.dev/, checked in headless Chrome
- [x] README: what / why / next
- [x] UI polish: "New project" wording, rotating loading phrases with a shine (reduced-motion aware),
      suggested first questions, progress bar, restyled panels, sources and viewer header
- [x] Conversation history per browser (`localStorage`, scoped to the project, cleared by a new one);
      the open conversation survives a reload
- [x] Production: the frontend sits behind Cloudflare Access (@brickanta.com addresses); uploads stay open
      to anyone signed in, and the Convex backend has no authentication yet (see the README's next steps)
- [x] Merge to main (history flattened into one commit per phase or topic)
- [x] Push the private repo, invite reviewers
