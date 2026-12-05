# Plan

Direction: **grounded, revision-aware Q&A with citations** over an FFU package.
Answers cite document + page, superseded revisions are down-ranked, and a small eval set
measures it. Quality over breadth: if time runs short, cut from the bottom of each phase.

## Phase 0: Foundations and guardrails ✅

- [x] git baseline commit (original repo untouched)
- [x] Effect 4.2 (pinned) + `@effect/tsgo` diagnostics as typecheck errors
- [x] Per-environment tsconfigs (server/Node, web/DOM, convex) on a strict base
- [x] Biome: format, lint, layer import boundaries (`noRestrictedImports` overrides)
- [x] Vitest + `@effect/vitest`; reference module `src/domain/FfuDocument.ts` with tests
- [x] `npm run check`, pre-commit hook, GitHub Actions CI
- [x] AGENTS.md / CLAUDE.md

## Phase 1: Effect backbone ✅

- [x] `src/server/convex/run.ts`: run Effects from query/mutation/action; typed errors → `ConvexError` → decoded in browser
- [x] Services: `DocumentStore`, `PdfText`, `Ingest`, `ChatAgent` (Effect AI `Chat` + `Toolkit`), OpenAI `LanguageModel` layer
- [x] Endpoints: `convex/documents.ts`, `convex/ingest.ts`, `convex/chat.ts` (replace `convex/ffu.ts`)
- [x] Fixed: document ids by array index → real Convex ids; errors returned as answer text → typed errors;
      unvalidated `JSON.parse` of tool args → Schema'd tool; one failed file aborting processing → per-file report
- [x] Effect UI app (`App`, `IngestPanel`, `ChatPanel`, live documents query); React removed
- [x] LEGACY lists removed
- [x] Verified end-to-end locally: `npx convex run chat:ask` answers via a `read_document` tool call

Known gaps carried forward: Vite bundles `data/*.pdf` into `dist/` (must not ship in a public deploy, fix in
Phase 2); no streaming; chat history lives only in the browser.

## Phase 2: Ingestion

- [ ] Per-page extraction → `pages` + `chunks` tables; embeddings with retry `Schedule` + bounded concurrency
- [ ] Server-side ingest job with progress (`ingestJobs`), client only uploads
- [ ] Persist `FfuDocumentRef` (revision metadata) per document

## Phase 3: Retrieval and grounded chat

- [ ] `Retriever`: vector search over latest revisions (+ keyword merge), include KFU change memos
- [ ] Tools: `search_documents`, `read_pages`; Schema-validated citations `{ documentId, page, quote }`
- [ ] Persist threads/messages; streaming if time allows

## Phase 4: UI

- [ ] Chat with citation chips → PDF viewer at the cited page
- [ ] Document list grouped by revision with "superseded" badge

## Phase 5: Evals

- [ ] 10–15 golden questions with expected source pages; retrieval recall + LLM-judge correctness

## Phase 6: Deploy and write-up

- [ ] Convex prod + Vercel; ingest sample FFU in prod
- [ ] README: what / why / next
- [ ] Invite reviewers to the repo
