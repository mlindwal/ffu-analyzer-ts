# Module reference

What each module is for, what it promises and what it relies on. Code files carry no comments
([ADR 0001](adr/0001-no-comments-in-code.md)); this is where that knowledge lives. The reasons behind the design are
in the [ADRs](adr/README.md), the domain vocabulary in [GLOSSARY.md](GLOSSARY.md), a guided tour for new developers in
[ONBOARDING.md](ONBOARDING.md).

Each heading names a file. `npm run check` verifies that every file named in a heading exists and that every
symbol in backticks below it occurs in that file, so rename both together.

## Domain (`src/domain`)

Pure modules shared by server and browser: Schemas, branded types, tagged errors and pure functions. No I/O, no
Convex, no DOM. Values that are stored in Convex are plain structs with `null`, never `undefined` or `Option`.

### `src/domain/FfuDocument.ts`

What an FFU file is, derived from its filename alone. Revision identity is a domain concept because answers must
come from the latest revision ([ADR 0010](adr/0010-revisions-from-filenames.md)).

- `SectionCode`: a section number from the FFU index, such as `09.1` or `13.22`.
- `IsoDate`: `YYYY-MM-DD` as written in filenames; sorts lexicographically.
- `FfuDocumentRef`: `code` is the section number for a `section` and the memo number (`KFU 2`) for a `changeMemo`;
  `revisedOn` is null for the original issue.
- `parseFilename` is total: every filename yields a ref, unknown shapes become `other`. It normalizes to NFC first.
- `revisionKey`: documents with the same key are revisions of one another.
- `RevisionOrder`: original issue (null) first, then by revision date.
- `latestRevisions`: the newest revision of each document; superseded ones are dropped.

### `src/domain/Document.ts`

- `DocumentSummary`: a processed document as the browser and the model see it. `id` is the Convex document id;
  `isLatest` is false when a newer revision of the same document exists.
- `IngestProgress`: live progress of the current ingest job, as the UI shows it.
- `groupDocuments`: change memos first (they amend everything else), then one group per number before the first
  dot of the code (`6`, `9`, `10`, `13`), headed by `groupHeading` with the title the AF gives that number, then
  files without a code ([ADR 0019](adr/0019-document-groups-titled-by-the-af.md)). A `DocumentEntry` is one document
  with its revisions, the latest first, named by the rest of its code (`13.10` → `10. Vägled. …`), in `numeric` order.

### `src/domain/DocumentListing.ts`

- `parseGroupTitles` reads the numbered groups ("10. Ej prissatt mängdförteckning") of the AF's list of tender
  documents: from the line naming "Förteckning över förfrågningsunderlag" to the next AF code, across pages.
  Lowercase lines continue a wrapped title; numbered documents ("10.1 …") and page headers are skipped.
- `groupNumber`, `entryNumber`: a code's number before the first dot, and the rest. `groupHeading` pads the number to
  two digits and adds the title when the AF has one.

### `src/domain/Chunking.ts`

Splitting page text into retrieval chunks ([ADR 0007](adr/0007-page-bounded-chunks.md)).

- `PageText.page` is 1-based; `Chunk.ordinal` is the chunk's 0-based position within its document.
- `normalizeText` collapses PDF extraction noise: runs of spaces, trailing spaces, three or more blank lines.
- `splitLong` cuts text into pieces of at most `max` characters at a sentence end, else a word boundary, else hard.
- `tail` returns the last `overlap` characters of a chunk, starting at a word boundary.
- `chunkPages`: chunks never cross a page; empty pages (drawings without a text layer) yield no chunks.

### `src/domain/Retrieval.ts`

- `SearchHit`: one retrieved chunk as the model sees it in search results; `isLatest` is false when a newer revision
  of its document exists.
- `fuseRankings`: reciprocal rank fusion with `RRF_K`; deterministic, ties keep first-seen order
  ([ADR 0008](adr/0008-hybrid-retrieval-rrf.md)).

### `src/domain/Citations.ts`

- `citationMarker` is how the model writes a source: `[[<document id>:<page>]]`, right after the claim.
- `resolveCitations` turns markers into `[n]` references. Only pages in `seen` (keyed by `pageKey`, valued by
  filename) become a `Citation`; other markers are removed and counted in `dropped`. The same page cited twice
  keeps one number. Removing a marker can leave a space before punctuation, which is tidied.
- `CitedAnswer.text` holds `[n]` markers that refer to `citations`.
- `resolvePartialCitations`: the same rule for text still being written. `withoutUnfinishedMarker` holds back a
  marker cut off at the end, so raw `[[…` never shows, and numbering by first use keeps every chip's number as the
  text grows ([ADR 0015](adr/0015-streaming-answers-through-drafts.md)).
- `PageRef`: a page to show in the viewer, from a citation chip or the document list.

### `src/domain/Chat.ts`

- `ChatTurn`: one turn in the shape the agent accepts as history.
- `ChatMessage`: a stored message as the browser shows it.
- `AnswerDraft`: an answer being written: its text so far with verified citations, or, before text arrives, the step
  the agent is on (`activity`).
- `ThreadView`: a thread's messages and its draft, read together so the stored answer replaces the draft at once.

### `src/domain/SavedConversations.ts`

The conversations this browser has had about the current project ([ADR 0012](adr/0012-conversations-without-sign-in.md)).

- `SavedConversation`: `title` is the first question; `startedAt` is epoch milliseconds.
- `SavedConversations`: `jobId` is the project the conversations belong to; `active` is the conversation to reopen
  after a reload (null for a fresh one); `conversations` are newest first, at most `MAX_SAVED_CONVERSATIONS`.
- `HistoryChange`: `ProjectChanged` (anything saved for another project is dropped), `Started` (a new conversation
  with its first question as title), `Selected` (the user switched; null is a fresh one).
- `savedFor`: what is saved for a job; nothing if the history belongs to another project.
- `applyHistoryChange`: the only way the history changes.

### `src/domain/DocumentRoles.ts`

What each document is for, from its parsed filename ([ADR 0016](adr/0016-project-overview-from-verified-extraction.md)).

- `documentRole`: change memos by kind; the AF, quantity lists, drawing lists and deviations by title (so it does not
  depend on a numbering scheme); any other numbered document is an appendix.
- `sectionSources`: the page ranges an overview section reads. Only current documents with pages; the AF and change
  memos in full for both sections, the first page of every other document for the project section; the quantity
  lists in full for the quantities, each with its `previousRevision` (the newest superseded document with the same
  code) to compare against.

### `src/domain/QuantityItems.ts`

The parser for quantity lists ([ADR 0017](adr/0017-quantities-parsed-grouped-by-the-model-counted-by-code.md)).

- `parseQuantityPages`: a line ending in a `QuantityUnit` and an amount (after an optional R/O column, before an
  optional price) is an item of the nearest AMA code heading above it; a code alone on its line takes its title from
  the next line. A label in quotes that wraps is joined to the line that carries the quantity.
- Discipline headings are a single chapter letter with an uppercase title, on its line or the next; titles that wrap
  are joined, and a line ending in a hyphen or comma always continues.
- `parseAmount` reads space-grouped thousands and decimal commas.
- Revisions ([ADR 0018](adr/0018-quantity-revisions-diffed-by-code.md)): `revisionLetter` reads the letter from the
  page header (`2025-02-13 A`); marks up to it are stripped from line starts, except on discipline headings, and the
  codes whose block carries the current mark are `markedCodes`. A marked line with an amount and no unit is a
  `UnitlessLine`. Text that is only a code reference (prose wrapped onto a quantity line) is dropped.

### `src/domain/QuantityChanges.ts`

`diffRevisions` compares two parsed revisions ([ADR 0018](adr/0018-quantity-revisions-diffed-by-code.md)). Items pair
by code, text (whitespace-normalised) and unit, in order within a key; unpaired ones are added or removed. A
`UnitlessLine` takes the unit of the same item, else of its code, in the previous revision (`unitAssumed`). Each
changed code totals all its items per unit in both revisions. `marked` is whether the code carries the revision's
mark; `unmarkedChanges` counts the rest (zero when the revision has no letter, as nothing could be marked).

### `src/domain/Quantities.ts`

- `groupDisciplines` splits items by the chapter headings the document prints, else keeps the whole document as one
  discipline titled by `listTitle`. Item ids run across documents and are what the model refers to.
- `applyGrouping` turns the model's `MaterialGrouping` into materials: unknown or reused ids are dropped and counted,
  empty materials disappear, and `totalsOf` adds up each material's items per unit.
- `ungroupedItems`: items in no material, listed apart in the view.

### `src/domain/Overview.ts`

The overview's facts and their checks.

- `ProjectFacts`, `TimelineFacts`: the Schemas the model fills, and how they are stored. Every fact has a `Source`
  with a verbatim `quote`.
- `verifySource` keeps a source only when its quote (at least `MIN_QUOTE_LENGTH` characters) is on the cited page or
  in its document's filename (a drawing's text is often only labels); whitespace, case, quote marks and dash styles
  do not matter. It replaces the filename with the store's.
- `verifyProject`, `verifyTimeline` drop unverified facts and count them; `verifyTimeline` also blanks a date that
  is not `YYYY-MM` or `YYYY-MM-DD` and orders milestones by kind (`orderMilestones`).
- `milestonesByPhase` groups kinds into tender, contract and deliverables for the view.
- `OverviewView`: what the browser reads, one state per section; `missing` means never requested.

### `src/domain/Errors.ts`

Errors that cross the Convex boundary ([ADR 0004](adr/0004-typed-errors-across-boundary.md)). `AppError` is the union;
`describeAppError` gives each a short, user-facing line. Anything else reaches the browser as `InternalError`.

## Server (`src/server`)

Effect services and Layers. Action-side services call database-side programs (`*Queries.ts`) through `internal.*`
Convex functions ([ADR 0003](adr/0003-thin-convex-endpoints.md)).

### `src/server/convex/run.ts`

The one place where Effect programs meet Convex handlers.

- `runQuery`, `runMutation` provide the invocation's context; `runAction` builds the given Layer per invocation on
  top of `ActionCtx`, turning Layer construction failures into defects.
- `exitToConvex`: success returns the value; an `AppError` is thrown as `ConvexError` with Schema-encoded data; a
  defect or interruption becomes `InternalError`. Exported for tests.
- `logDefects` logs the full cause of defects only.
- `withInvocationConsole` provides the invocation's `console` on every run; without it, logs after the first
  invocation disappear.

### `src/server/convex/ConvexCtx.ts`

`QueryCtx`, `MutationCtx`, `ActionCtx`: the current invocation's context as services. Provided per call by the
runners, never constructed elsewhere, so service interfaces stay free of the Convex context.

### `src/server/convex/writeRetry.ts`

`withWriteRetry` runs a mutation call from an action and retries write-rate rejections (`isRateLimit`) with capped,
jittered exponential backoff, up to 12 times (about a minute). Any other rejection is a defect.

### `src/server/ai/OpenAi.ts`

- `OpenAiClientLive` reads `OPENAI_API_KEY` from the Convex deployment environment as a redacted config.
- `OpenAiLanguageModelLive`: the chat model; `OPENAI_MODEL` overrides the default.
- `OpenAiEmbeddingModelLive`: `text-embedding-3-small` at `EMBEDDING_DIMENSIONS`, which must match the vector index
  in `convex/schema.ts`.

### `src/server/ai/Embeddings.ts`

Wraps `EmbeddingModel` with ingestion's policies: `EMBEDDING_BATCH` inputs per request, `CONCURRENT_REQUESTS` at a
time, retries for retryable errors only.

- `embedAll` returns one vector per input, in input order.
- `layerTest`: deterministic bag-of-words vectors (`hashEmbed`), so texts sharing words get similar vectors. Enough
  to test retrieval wiring without a network.

### `src/server/ai/ScriptedLanguageModel.ts`

Test double for `LanguageModel`: replays a script of turns (text, tool calls, or text followed by tool calls) and
records every prompt in `ScriptedPrompts`. Streamed text arrives in deltas of `STREAMED_DELTA_LENGTH` characters, so
tests see drafts grow. Fails with an `AiError` once the script runs out, so a test notices an unexpected extra turn.

### `src/server/ingest/Ingest.ts`

One uploaded file: extract pages, normalize, chunk, embed, store ([ADR 0006](adr/0006-server-side-ingestion.md)).

- `processFile` never fails: it records `done` or `failed` with a reason on the file's row, and logs crashes.
- A saved document keeps its upload as the PDF for the viewer; otherwise the upload is deleted.
- A job replaced during processing is skipped (`findFile` is none) or discarded (`save` returns none).

### `src/server/ingest/IngestJobs.ts`

Job bookkeeping from an action. `findFile` is none when the file is gone or its job was replaced. `layerMemory`
records status changes in `IngestJobsMemory` for tests.

### `src/server/ingest/IngestQueries.ts`

The database side of ingest jobs ([ADR 0005](adr/0005-job-scoped-data.md)).

- `startJob` inserts the job and one row per file (filenames in NFC) and schedules one `processFile` action per file
  plus `cleanupStale`.
- `findFile` returns null for a file of a replaced job.
- `cleanupStale` deletes one batch and reschedules itself while `cleanupStaleBatch` reports more. A batch deletes from
  the oldest non-current job, in order: one document's rows, then a thread's messages and the thread, then files and
  their uploads (a file still queued never reached its action's cleanup, so its upload is still stored), then the job.
  Overview sections go first.
- `setFileStatus` calls `startWhenIngested` when a file finishes, which starts the overview once.

### `src/server/ingest/PdfText.ts`

`extractPages`: per-page plain text from PDF bytes, 1-based. `layerTest` treats the bytes as UTF-8 with pages
separated by form feeds, and fails for a filename ending in `.broken.pdf`.

### `src/server/documents/DocumentStore.ts`

Documents and uploads from an action, which has no database access of its own.

- `readPages`: `documentId` is untrusted (it may come from the model).
- `save` stores a document with its pages and embedded chunks and takes ownership of the upload. It returns none
  when the job was replaced meanwhile; a failure part-way removes what was written.
- `PAGE_BATCH` and `CHUNK_BATCH` keep each mutation well under the write rate (a chunk carries ~12 KB of embedding).
- `layerMemory` provides `DocumentStoreMemory` so tests can inspect and steer it; documents saved for another job
  than `currentJob` are dropped, as for a replaced job.

### `src/server/documents/DocumentQueries.ts`

The database side of documents. Everything is scoped to `currentJob` (the newest `ingestJobs` row).

- `currentDocuments`: the current job's documents with `isLatest`, sorted by filename.
- `searchChunks`: full-text search (`SEARCH_CANDIDATES`) fused with the action's vector hits, top `limit` as
  `SearchHit`s.
- `findPages`, `fileUrl`: null when `documentId` is not a current document.
- `createDocument` returns null and `addPages`/`addChunks` return false when the job is no longer current
  (`isCurrentDocument`).
- `deleteDocumentBatch` deletes up to `DELETE_BATCH` rows (chunks, then pages, then the document and its PDF) and
  returns true once the document is gone.
- `StoredRef`: `FfuDocumentRef` as stored, with the revision date as a plain string.

### `src/server/retrieval/Retriever.ts`

`search` embeds the query, runs the vector search (`VECTOR_CANDIDATES`; Convex allows up to 256) and calls
`documents.search` for fusion; at most `SEARCH_LIMIT` hits reach the model. `layerMemory` is word-overlap search over
`DocumentStoreMemory`, one hit per matching page.

### `src/server/chat/ChatAgent.ts`

The tool-calling agent ([ADR 0009](adr/0009-tool-agent-verified-citations.md)).

- `systemPrompt`: rules plus one line per document (`describeDocument`).
- `FfuToolkit`: `search_documents` and `read_pages`; `read_pages` is clamped to `MAX_PAGES_PER_READ` pages
  (one tool result stays well inside the context window). Tool failures return to the model as results.
- `seenPages`: every page a tool returned in this conversation, keyed by `pageKey`, valued by filename. The stored
  answer is resolved against it; while streaming, `pagesInResult` collects the same pages from each tool result.
- `answer` streams at most `MAX_TOOL_STEPS` model rounds and reports an `AnswerDraft` to `onProgress` on every new
  step and text delta ([ADR 0015](adr/0015-streaming-answers-through-drafts.md)). Text from a round that ends in
  tool calls is taken back. A last round that still calls tools fails with `ToolStepLimitExceeded`.
- `describeToolCall`: the step shown to the user, from the tool's parameters (decoded, since streamed parameters are
  untyped): what is searched for, or which file and pages are read.

### `src/server/chat/Conversation.ts`

`ask` stores the question, reads the thread's history on the server (never from the client), answers, stores the
answer, and returns the thread id (new when `threadId` is null). On failure the question is removed again, with its
draft. Drafts are saved on every new step and otherwise at most every `DRAFT_INTERVAL_MS` (`throttledDrafts`).

### `src/server/chat/ChatThreads.ts`

Conversations from an action. `addQuestion` with a null `threadId` starts a thread for the current documents and
turns the mutation's refusals (`NoDocuments`, `ThreadNotFound`) into typed errors. `saveDraft` is best-effort: a
failed write is logged, never fails the answer. `layerMemory` exposes stored messages, current drafts and every
saved draft through `ChatThreadsMemory`.

### `src/server/chat/ThreadQueries.ts`

The database side of conversations. A thread belongs to the job that was current when it started; once replaced,
it is gone for the user and the stale-data cleanup deletes it
([ADR 0005](adr/0005-job-scoped-data.md)).

- `findCurrentThread`: the thread, if the id names one of the current job.
- `historyBefore`: the conversation before a message, as model history.
- `addQuestion` returns refusals as data, since it is called from an action.
- `startThread`: a new, empty thread for the current job; fails with `NoDocuments` before there is one. The browser
  starts a thread before asking, so it can watch the first answer being written.
- `getThread`: messages and draft of a current thread, or null.
- `saveDraft` keeps one draft per thread; `addMessage` and `deleteMessage` delete it in the same mutation, and
  `deleteDrafts` is shared with the stale-data cleanup.

### `src/server/overview/OverviewExtractor.ts`

One `generateObject` call per section over the section's pages (`pagesPrompt` tags each page with its document id
and page number, which the model must cite). The rules the reading sections share are in `SOURCE_RULES`.
`materials` instead gets one discipline's parsed items and returns item ids per material (`MATERIALS_TASK`).

### `src/server/overview/QuantityOverview.ts`

`quantityOverview` parses each quantity list, groups disciplines, and asks for each discipline's materials,
`GROUPING_CONCURRENCY` at a time. Any failed call fails the section. A list read with its previous revision also gets
its `RevisionChanges`, computed without a model. Quantities stored before revisions existed decode with none.

### `src/server/overview/Overview.ts`

`generate` runs one section: it claims the run (`OverviewSections.begin`; false means superseded, so it stops), reads
the section's pages, extracts, verifies, and stores the facts or a readable failure. Pages are read
`PAGE_READ_CONCURRENCY` documents at a time.

### `src/server/overview/OverviewSections.ts`

The action side of the section rows. `layerMemory` records calls in `OverviewSectionsMemory`; its `current` option
decides what `begin` returns.

### `src/server/overview/OverviewQueries.ts`

The database side of the overview ([ADR 0016](adr/0016-project-overview-from-verified-extraction.md)).

- `requestSections` queues sections for a job, bumping each row's `run`, and schedules one action per section.
  `generateOverview` does it for the current job (all sections when given none).
- `startWhenIngested` requests every section once all of a current job's files have finished, at least one of them
  processed, and only if the job has no overview yet.
- `beginSection` marks a queued run running and returns false for a superseded run or job; `finishSection` ignores
  a superseded run.
- `getOverview` decodes stored content through the Schemas; content that no longer decodes shows as no facts.
- `deleteOverview` is the cleanup's first step for a stale job.

## Convex (`convex/`)

### `convex/schema.ts`

- `EMBEDDING_DIMENSIONS` must match the embedding model's output.
- `documents`: one processed file; revision metadata parsed from the filename (`src/domain/FfuDocument.ts`); `file` is the original PDF, deleted with
  the document. Everything under a document is scoped to its job.
- `pages`: extracted text per page (1-based); pages without a text layer are stored empty.
- `chunks`: page-bounded text with its embedding; vector index `by_embedding` and search index `by_text`, both
  filtered by `jobId`.
- `threads`, `messages`: conversations about one job's documents, removed with the job.
- `drafts`: the answer being written in a thread, at most one; deleted when the answer is stored or fails.
- `overviewSections`: one row per job and overview section with its status, `run` and JSON content.
- `ingestJobs`: one upload of an FFU; the newest is current. `ingestFiles`: one row per uploaded file with its status.

### `convex/validators.ts`

Argument validators shared by endpoint files; they mirror the domain Schemas.

### `convex/ingest.ts`

`processFile` is scheduled once per file when an ingest job starts (`convex/ingestJobs.ts`).

### `convex/ingestJobs.ts`

`start` replaces all documents with the uploaded files; processing continues on the server.

### `convex/chat.ts`

`ask` asks a question in a thread (null starts one) and returns the thread id; messages arrive through the
thread's live query (`convex/threads.ts`).

### `src/server/documents/GroupTitles.ts`

`listGroupTitles` parses the current AF's pages (`documentRole` administrative, latest revision) for its group
titles; none when there is no AF.

### `convex/documents.ts`

`fileUrl` returns a short-lived URL of the document's PDF, or null when it is not a current document.

### `convex/threads.ts`

`start` creates a thread for the current documents and returns its id. `get` returns a thread's messages and draft,
or null when the thread is gone. `saveDraft` is internal.

### `convex/overview.ts`

`get` returns the current job's overview. `generate` (re)generates the given sections, all when empty.
`beginSection` and `finishSection` are internal.

### `convex/overviewActions.ts`

`generateSection` runs one section; scheduled by `src/server/overview/OverviewQueries.ts`.

## Browser (`src/web`)

Effect UI ([ADR 0011](adr/0011-effect-ui-browser.md)). `main.ts` provides platform Layers; components provide their
own.

### `src/web/main.ts`

Provides the Convex connection, the HTTP client and `ConversationHistory` over `localStorage`, once for the whole
app. `Layer.suspend` reads `document` when the Layer is built, not at import time.

### `src/web/backend/Convex.ts`

The browser's only connection to Convex. Every call fails with a decoded `AppError` (`toAppError`); anything that is
not a `ConvexError` (network, auth, a server bug) becomes `InternalError`. `watch` emits the query's result now and
after every change. `layerTest` is a fake backend keyed by function name (`documents:list`, `chat:ask`); calling a
function without a handler is a defect, so a test notices.

### `src/web/chat/ConversationHistory.ts`

This browser's saved conversations, kept under `STORAGE_KEY` through a `KeyValueStore`. One shared value for the
whole app: provide the Layer once, in `src/web/main.ts`. Storage problems only cost the history, never the chat. `layerMemory`
is for tests and stories.

### `src/web/chat/components/ChatPanel.ts`

A persisted conversation: its model, `update`, Commands and subscriptions. The thread lives on the server: the panel
keeps its id, watches its messages and draft live (`LiveThread`), and shows the question being answered until the
stored copy arrives. The composer stays disabled while an answer is being written, also after a reload.

- `asking` is the question being answered; `answered` means the server replied and the panel waits for the stored
  answer, so the list never goes blank in between. `thinkingStep` advances while asking; the ticker skips its
  immediate first emission so the first phrase stays up a full `THINKING_INTERVAL`.
- `restoreActive`: after a reload, reopen the conversation that was open once both the project and the saved history
  are known; asking first wins.
- `answerStored`: whether the thread already holds the answer to the question; a thread that is gone holds nothing
  more to wait for. In the same thread the answer may be stored before the action replies.
- `LoadedProject`: a replaced project took its conversations with it. `FailedAsk` with `threadGone` starts a new
  thread on the next question.
- A first question runs `StartThread`, whose `StartedThread` records the conversation in History and runs
  `AskQuestion` in the new thread (`askIn`): the panel watches the thread before the answer is written, and a reload
  mid-answer reopens it.
- `AskQuestion` runs one question at a time; `RecordHistory` saves history changes and needs `ConversationHistory`,
  which `src/web/main.ts` provides once for the app.

### `src/web/chat/components/ChatPanelMessage.ts`

`ChatPanelMessage` and `ChatPanelEvent`, apart from the component so that the view module can use them without an
import cycle. `TickedThinking` shows the next loading phrase; `LoadedThread` means the open thread's stored messages
changed; `LoadedProject` carries the current ingest job, or null.

### `src/web/chat/components/ChatView.ts`

The pure view of a conversation over `ChatViewState`: `chatHeader`, `turnList`, `composer`.

- `THINKING_PHRASES` rotate while the agent works; the first says what is actually happening.
- `SUGGESTED_QUESTIONS` are starting points for a first visit, answerable from any FFU.
- `conversationTitle`: the saved title of the open conversation, else its first question, else the question being
  asked.
- `pendingQuestion`: the question being answered, unless the stored copy already arrived live (it is not shown twice).
- `answerInProgress`: a draft exists, or a question is being asked whose answer has not arrived (`answerArrived`).
  The pending turn then shows the loading phrase with the agent's current step under it, and once text arrives,
  the text itself with live chips. The list is `aria-busy` meanwhile, so screen readers announce the answer once.
- On a narrow screen the New conversation button reads "New" (`wide-only` hides the rest), leaving room for the title.

### `src/web/chat/components/AnswerView.ts`

Renders an answer's Markdown without raw HTML and turns `[n]` references into buttons (`AnswerView`); `SourceList`
lists the sources.

### `src/web/documents/components/DocumentList.ts`

The current documents in the groups of `groupDocuments`, every group with its heading, superseded revisions indented
under the current one and marked. The group titles come from `LiveGroupTitles`; until they arrive, headings are the
numbers alone. Opening a document shows it in the viewer; the shown one is highlighted, and opening it again closes
the viewer.

### `src/web/ingest/components/NewProject.ts`

The header's New project button: a dialog that warns that a new project replaces the current documents and
conversations, then lets the user choose PDFs. `UploadFfu` uploads them to Convex storage (`UPLOAD_CONCURRENCY` at a
time) and starts an ingest job. The dialog stays open until the upload is done. Chosen files never enter the model,
since a `File` is not plain data; Convex upload URLs answer with a storage id that `ingestJobs.start` validates.

### `src/web/ingest/components/IngestStatus.ts`

The sidebar's word on the current FFU, shown only when it needs attention: none yet, processing (with a progress
bar), or failed files. A finished FFU says nothing here; the Documents heading counts it. `statusLine` builds the
text.

### `src/web/kit/describeFailure.ts`

`describeFailure`: user-facing text for a failed query, which carries a `Cause` rather than an error.

### `src/web/queries/LiveIngestProgress.ts`

Server-side progress of the current ingest job, null before the first one, pushed by Convex.

### `src/web/queries/LiveThread.ts`

A thread's messages and draft (`ThreadView`), pushed by Convex; null once the thread is gone.

### `src/web/chat/FollowLatest.ts`

Keeps the answer list scrolled to the newest text while the reader is within `AT_BOTTOM_PX` of the bottom; scrolling
up stops following until they return. Listeners and the observer go with the element.

### `src/web/queries/LiveGroupTitles.ts`

The AF's group titles (`documents:groupTitles`), pushed whenever the documents change.

### `src/web/queries/LiveDocuments.ts`

The current documents with revision metadata, pushed whenever they change.

### `src/web/queries/DocumentFileUrl.ts`

Where to load a document's PDF from; null once the document is gone.

### `src/web/queries/LiveSavedConversations.ts`

This browser's saved conversations, updated as they change.

### `src/web/App.ts`

The layout and the state shared between panels: which page the viewer shows and whether the sidebar is out.

- `closing`: the viewer is animating closed and stays rendered until `VIEWER_MOTION` has passed, which must match
  `--viewer-motion` in `src/web/styles.css`. Opening a document while it closes reopens it.
- `NARROW_VIEWPORT` must match the narrow layout's media query in the stylesheet: one column, the sidebar slides over
  the chat, the viewer is a sheet over it.
- `sidebarOpen` null means the viewport's default (open when wide, closed when narrow), left to the stylesheet so a
  narrow page never flashes the sidebar open before the media query reports. Crossing the breakpoint returns to that
  default.
- On a narrow screen, opening a document closes the sidebar, and `escapeClosesTopLayer` makes Escape close whichever
  of sidebar and viewer is on top.
- Whatever is out of view or covered is `inert`, so it also leaves the tab order.

- `MainTabs`: Overview (the default), Quantities and Conversation over the main area, all kept mounted, so a
  conversation keeps its state while another tab is shown.
- `OpenedQuantities` switches to Quantities and sets `focus`, the discipline to scroll to; its `seq` grows on every
  request, so asking for the same discipline again scrolls again.

### `src/web/overview/components/OverviewPanel.ts`

The overview tab: one card per section with its status, a regenerate button, and the facts. A project without an
overview gets one Generate button. `GenerateOverview` calls `overview:generate`. Source chips emit `OpenedSource`,
which `src/web/App.ts` maps to the viewer. The quantities card is only a summary (`quantitiesSummary` in
`QuantitiesSummary.ts`): each discipline with its counts, linking to the Quantities tab (`OpenedQuantities`), and
what the latest revision changed, linking to those changes.

### `src/web/overview/components/OverviewView.ts`

`projectView` and `timelineView` render verified facts. `sourceChip` shows the document's code and page and puts
the quote in its tooltip.

### `src/web/kit/pageChip.ts`

`pageChip`: a chip with the document's short name (`shortName`) and page that sends the caller's message for that
page; overview sources and quantity items share it.

### `src/web/quantities/components/QuantitiesPanel.ts`

The Quantities tab ([ADR 0017](adr/0017-quantities-parsed-grouped-by-the-model-counted-by-code.md)): the
quantities section in full, with its status and `RegenerateQuantities`, which regenerates only that section.

### `src/web/quantities/balanceColumns.ts`

`balanceColumns` puts each card in the column that is shorter so far, then swaps the columns if the right came out
longer, so the left is never the shorter. Each card keeps its index: on a narrow screen the columns dissolve
(`display: contents`) and the cards' CSS order, which the view sets from that index, restores reading order. CSS columns could not do this: cards may
not break, and they filled the right column 1100px past the left.

### `src/web/quantities/ScrollToAnchor.ts`

`ScrollToAnchor` scrolls the panel to the element whose `ANCHOR_ATTRIBUTE` is the key in `AnchorFocus` (a discipline,
or a document's revision changes), opening it if it is a closed details element when mounted and whenever the focus
changes. It waits a tick so the tab's content is laid out first.

### `src/web/quantities/components/RevisionChangesView.ts`

`revisionChangesView`: what the revision changed, at the top of its document (anchor `revisionAnchor`), as a warning
notice that starts closed: one line of counts (`changesSummary`, shared with the overview's link) and what to check
(`toCheck`: codes changed without a mark, lines without a unit). Open, it lists the changed codes with their totals
("Total unchanged" when every unit kept its amount), each change with chips to the previous and the current revision.

### `src/web/quantities/formatQuantity.ts`

Swedish number format with English unit labels (`unitLabel`: pcs, m², m³…).

### `src/web/quantities/components/QuantitiesView.ts`

Disciplines under their document, each with its materials (in Swedish number format, with English
unit labels) and, in a `details`, the items behind a material, each with its page. Items in no material are listed
apart (`other-items`). `estimatedHeight` guesses a card's height from its materials for `balanceColumns`; the
items are folded away, so materials decide it.

### `src/web/queries/LiveOverview.ts`

The current job's overview (`overview:get`), live.

### `src/web/viewer/components/PdfViewer.ts`

Shows one page of a document. Wide screens use the browser's own PDF viewer (`#page=`, with its search and zoom).
Narrow screens draw the pages at the screen's width with `PdfPages`, since phone browsers show a framed PDF at its
printed size (iOS Safari) or not at all (Android Chrome). Changing the page re-keys the frame or the pages, because a
hash change alone does not make every browser's viewer jump. The model's `pages` records how drawing fared for the
document and page in `key` (`documentId:page`); on failure the viewer points to Open in new tab.

### `src/web/viewer/PdfPages.ts`

A Mount that draws a PDF with pdf.js, each page as wide as the element, scrolled to one page. Re-key the element to
show another document or page. pdf.js and its worker load on first use only (`loadPdfJs`).

- `openDocument`: releasing the loading task frees the document and its worker, even mid-load.
- `layOutPlaceholders`: one placeholder per page with the first page's proportions, so a long document is laid out at
  once and opens as fast as a short one.
- `pagesComingIntoView`: an `IntersectionObserver` names pages within `DRAW_AHEAD` of the visible area; one fiber
  draws them in turn while the element lives.
- `drawPage` renders at the device's pixel density (capped at `MAX_PIXEL_RATIO`) and shows the canvas at the slot's
  width. One unreadable page leaves its placeholder blank and logs a warning; the others still draw.
- `PdfPagesStatus` reports `Shown` once laid out, or `Failed` with a reason.

### `src/web/styles.css`

One light theme with a deep blue accent and a sparing amber highlight, in sections: layout, panels and controls, new
project and status, document list, chat, answers, PDF viewer.

- Layout is a grid whose sidebar track is 0 when retracted and whose viewer track is 0fr while closed. The viewer
  opens like a drawer: its column grows while the viewer keeps its final width, right-aligned, so the PDF never
  reflows; closing runs backwards and the app keeps the viewer until the column has closed (`--viewer-motion`).
- Narrow screens: one column with the chat first; the sidebar slides over it from the left with a backdrop, the viewer
  is a sheet sliding up from the bottom, and pages are drawn at the column's width (`.pdf-pages`). Keep the breakpoint
  in step with the narrow-viewport query in `src/web/App.ts`.
- The pending answer has the answer's width: the loading phrase with the current step under it, then the text as it
  streams, with a caret after its last block. The stored answer replaces the streamed text without animating, since
  it is the same text. Loading phrases shine; reduced motion turns the motion off.
- Long filenames and URLs wrap instead of widening the chat; turns keep their full height and the list scrolls.
- The overview lays out by its own width (container `overview`), not the viewport's: its two sections sit side by
  side from 920px, the timeline the narrower, so opening a document returns it to one column; below 440px labels and dates stack above their
  values. The quantities summary spans both columns. The Quantities tab has its own container (`quantities`):
  discipline cards in two balanced columns from 920px.

## Evals and scripts

### `evals/cases.ts`

Questions about the sample FFU with known answers ([ADR 0013](adr/0013-golden-question-evals.md)). `ExpectedSource`
names a filename substring and the pages that hold the answer (citing any of them counts); `sources` is empty for a
question the documents do not answer, which must match `ABSTAIN`. Every pattern in `facts` must match the answer.

### `evals/score.ts`

`scoreAnswer`: `fileHit` (some citation in an expected file), `pageHit` (an expected file and page), `factRecall`
(share of fact patterns found). A case without expected sources is judged by its facts alone; citing what the
documents say around it is fine. Filenames are compared in NFC (`contains`).

### `scripts/eval.ts`

Runs the cases through the real `chat:ask` endpoint and prints a scorecard; costs OpenAI calls, so it is not part of
`npm run check`. `npm run eval -- warranty turnover` runs only those cases. Results are discarded when a new ingest
job replaced the documents during the run. The full report goes to `evals/results/`.

### `evals/overview.ts`

Golden overview facts: for each, where to look in the `OverviewView` (`candidates`), a pattern the value must match,
and the file and pages the source must cite. `scoreOverview` passes a case when one candidate matches both.
Quantity cases count parsed items per document (`itemCount`), or add up one unit over every material whose name
matches (`materialSum`), since the model may split a material by product. Revision cases read the stored diff
(`revisionCount`, `codeChanges`): a change matches as `text before → after unit`, prefixed `unmarked:` when its code
carries no mark.

### `scripts/eval-overview.ts`

`npm run eval:overview` scores the deployment's stored overview; `-- --generate` regenerates it first and waits.

### `scripts/seed.ts`

Uploads every PDF under `data/` to the deployment in `.env.local` (or `CONVEX_URL`) and starts an ingest job, as the
browser does. `npm run seed -- 13.1 KFU` uploads only files whose name contains an argument.

### `scripts/comments.ts`

`findComments` finds comments in a source file by `Syntax`. Scripts (TypeScript, JavaScript, JSON with comments) are
scanned with `ScriptScanner`, which skips strings, template literals (scanning their `${}` expressions) and regex
literals; a slash starts a regex unless it follows a value (an identifier, a number, `)`, `]`, `}`) and that value is
not one of `KEYWORDS_BEFORE_EXPRESSION`. CSS and HTML have their own scanners. `syntaxOf` maps an extension to a
syntax.

### `scripts/git.ts`

`repoFiles` lists tracked and new, non-ignored files (so a check sees a file before it is staged); `isIgnored` asks git
whether a path is ignored.

### `scripts/check-comments.ts`

Fails when a tracked or new, non-ignored code file contains a comment, listing each with file and line
([ADR 0001](adr/0001-no-comments-in-code.md)).

### `scripts/docRefs.ts`

The pure part of the docs check: `pathReferences` finds repository paths in links and code spans, `fileSections`
pairs each file heading with the identifiers named below it, `lineCitations` finds line numbers cited after a file
name, and `missingAdrs` finds ADR files absent from the index. Fenced code blocks are skipped.

### `scripts/check-docs.ts`

Runs the docs check over `README.md`, `AGENTS.md` and `docs/`
([ADR 0014](adr/0014-mechanical-guardrails.md)). A path that does not exist passes only when git ignores it.
