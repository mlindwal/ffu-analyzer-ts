# Deep dive: answers you can check, retrieval, revisions

The README makes three claims about how the FFU Analyzer answers questions. This document explains
each one at two levels. **In one minute** is the short version, for readers who want the idea without the code.
**How it works** walks through the code, with the constants and the files. **Trade-offs** and
**Alternatives** say why it was built this way and what else would have worked.
[ONBOARDING.md](ONBOARDING.md) covers the whole codebase; this document stays with the three claims.

- [The big picture](#the-big-picture)
- [1. Answers you can check](#1-answers-you-can-check)
- [2. Retrieval that suits tender documents](#2-retrieval-that-suits-tender-documents)
- [3. Revisions and change memos](#3-revisions-and-change-memos)
- [Frequently asked questions](#frequently-asked-questions)
- [Quick reference](#quick-reference)

---

## The big picture

An FFU (förfrågningsunderlag) is a tender package: a few dozen PDFs, some over 100 pages,
organised by section codes (09.1 AF, 10.1 mängdbeskrivning, …), plus change memos (KFU, "Ändrings-PM")
and revised versions of earlier files. A contractor pricing a bid needs exact answers, such as a date,
an amount or a requirement, and needs to know _where_ the answer comes from.

The three claims build on each other:

```mermaid
flowchart LR
  subgraph ingest["Ingestion (once per project)"]
    pdf["FFU PDFs"] --> parse["Filename parsed:<br/>section code, title, revision date"]
    pdf --> pages["Text per page"] --> chunks["Chunks within pages<br/>+ embeddings"]
  end
  subgraph ask["Answering (per question)"]
    q["Question"] --> agent["Agent with tools:<br/>search_documents, read_pages"]
    agent --> check["Citations checked against<br/>the pages tools returned"]
    check --> ui["Answer with [n] chips<br/>that open the PDF at the page"]
  end
  chunks -- "2. hybrid search,<br/>bounded reading" --> agent
  parse -- "3. superseded flags,<br/>change memos" --> agent
  check -. "1. answers you can check" .-> ui
```

| Claim                    | Problem it solves                                                               | Core mechanism                                                                                             |
| ------------------------ | ------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| 1. Answers you can check | LLMs state things confidently and invent sources                                | The model cites `[[documentId:page]]`; only pages a tool really returned survive; chips open the PDF there |
| 2. Retrieval for tenders | Tender text mixes prose with exact codes; documents are too large to read whole | Page-aware chunks; vector + full-text search fused with RRF; reads capped at 6 pages                       |
| 3. Revisions and memos   | The same section exists in several versions; memos change earlier documents     | Filenames parsed into code + revision date; superseded flagged to model and UI; prompt points at KFU memos |

---

## 1. Answers you can check

### In one minute

The model doesn't answer from memory. It **searches** the documents and **reads** pages through two
tools, and must cite the page behind every claim. Before the answer is saved, the server checks each
citation against what the tools actually returned while producing _this_ answer. A citation to a page
the model never saw is removed, so **an invented source can't reach the user**. The citations that
remain become numbered chips; clicking one opens the original PDF at that page, so the reader can
verify the claim in seconds.

```mermaid
flowchart LR
  q["Question"] --> loop["Agent loop:<br/>search, read, repeat"]
  loop --> draft["Draft answer with markers<br/>[[docId:page]]"]
  loop -- "records every page<br/>a tool returned" --> seen["Pages seen"]
  draft --> resolve{"Marker's page<br/>in pages seen?"}
  seen --> resolve
  resolve -- yes --> chip["[n] chip + source list"]
  resolve -- no --> drop["Removed, warning logged"]
  chip --> pdfview["Click: PDF opens<br/>at that page"]
```

### How it works

**The agent loop** ([`src/server/chat/ChatAgent.ts`](../src/server/chat/ChatAgent.ts)). The model gets a
system prompt, the conversation so far (text only) and two tools:

| Tool               | Input                                    | Returns                                                                      |
| ------------------ | ---------------------------------------- | ---------------------------------------------------------------------------- |
| `search_documents` | `query`                                  | Up to 8 passages: document id, filename, page, `isLatest`, the chunk's text  |
| `read_pages`       | `document_id`, `first_page`, `last_page` | Full text of up to 6 consecutive pages, with the filename and the page count |

The loop runs at most `MAX_TOOL_STEPS = 10` model calls. A step that makes tool calls continues the loop;
the first step without tool calls is the answer. Ten steps without an answer fail with
`ToolStepLimitExceeded`, which the browser shows as a readable error. The question is then deleted again,
so a failed question doesn't stay in the thread.

**The citation format.** The system prompt tells the model to write `[[<document id>:<page>]]` after
every factual claim, with a real id as the example, and to cite only pages a tool returned. Ids are
Convex document ids, which the model sees in the document list in the prompt and in every tool result.
Filenames would be ambiguous (several revisions share a title) and awkward to parse.

**Checking the citations** happens in two pure functions, both unit-tested:

- `seenPages(transcript)` (`ChatAgent.ts`) walks the run's transcript and collects a
  `documentId:page → filename` entry for every page in a **successful** tool result: each search hit's
  page and each page `read_pages` returned. Results are decoded with the tools' own Schemas, so a
  malformed result contributes nothing.
- `resolveCitations(text, seen)` ([`src/domain/Citations.ts`](../src/domain/Citations.ts)) replaces each
  marker. A known page becomes `[n]`, numbered in order of first appearance; the same page cited twice
  gets the same number. An unknown page is removed and counted, and the agent logs
  `Dropped N unverifiable citation(s)`. Spaces left in front of punctuation are tidied.

```mermaid
sequenceDiagram
  autonumber
  participant B as Browser (ChatPanel)
  participant C as Convex action chat:ask
  participant A as ChatAgent
  participant M as LLM (OpenAI)
  participant T as Tools

  B->>C: ask(threadId, question)
  C->>C: store the question, load earlier turns (text only)
  C->>A: answer(question, history)
  loop at most 10 steps
    A->>M: system prompt + transcript + tool definitions
    M-->>A: tool calls
    A->>T: search_documents / read_pages
    T-->>A: hits and pages (appended to the transcript)
  end
  M-->>A: final text with [[docId:page]] markers
  A->>A: seenPages(transcript) then resolveCitations(text, seen)
  A-->>C: text with [n] + citations [{n, documentId, filename, page}]
  C->>C: store the answer with its citations
  C-->>B: threadId (the live messages query delivers the answer)
```

What `resolveCitations` does with one marker:

```mermaid
flowchart TD
  m["Marker [[k57abc:29]] in the text"] --> key["Key k57abc:29"]
  key --> known{"In pages seen?"}
  known -- no --> rm["Remove the marker, dropped += 1"]
  known -- yes --> numbered{"Already numbered?"}
  numbered -- yes --> same["Write the same [n]"]
  numbered -- no --> add["n = citations + 1<br/>add {n, documentId, filename, page}"] --> same
```

**In the browser** ([`AnswerView.ts`](../src/web/chat/components/AnswerView.ts)). The answer is Markdown,
rendered with Effect UI's parser with raw HTML switched off, since model output is untrusted. Each `[n]`
becomes a chip with an accessible name such as "Source 1: 09.1 AF Ekalunds Industriområde.pdf, page 29",
and a source list follows the answer. A chip emits `OpenedCitation`; `App` passes the page to the PDF
viewer. On a wide screen that's the browser's PDF viewer at `#page=N`; on a narrow screen pdf.js draws the
pages at the screen width, scrolled to the cited page. Citations are stored with the message, so they
survive reloads and are there when you reopen a conversation from History.

### Trade-offs

| Decision                                                             | Why                                                                                                                      | Cost                                                                                                                                                                                       |
| -------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Check that the page was _returned_, not that it _supports_ the claim | Deterministic, free, instant, unit-testable; removes the worst failure (invented sources)                                | A real page cited for the wrong claim gets through. The eval set and the clickable chips cover this, not the code                                                                          |
| "Seen" is per answer, from this run's transcript only                | Earlier answers reach the model as text with `[n]`, not tool results; reusing them unchecked would launder old citations | Follow-up questions re-search or re-read pages the model saw before: a few more tool calls                                                                                                 |
| A search hit counts as seen                                          | Search hits carry the page's text; requiring a full read for every citation doubles the calls                            | The model may cite from a ≤ 1,800-character excerpt. The prompt requires a full read before stating dates, amounts or that something is missing (this fixed the eval's one recurring miss) |
| Drop an unknown citation silently (logged)                           | The user never sees a broken or invented source; the answer still arrives                                                | The claim it supported stays, now uncited. Flagging or retrying would be stricter (see Alternatives)                                                                                       |
| Inline markers in free text                                          | Works with any chat model; the citation sits next to its claim; easy to render as chips                                  | Relies on the model following the format. Unknown formats are simply text; the evals measure page hits                                                                                     |
| Page granularity                                                     | Matches how people check a PDF ("see page 29"); pages are stable across extraction                                       | No highlight of the exact sentence on the page                                                                                                                                             |

### Alternatives

| Alternative                                                                                                           | Pros                                                                                | Cons                                                                                                           |
| --------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| **No validation**, trust the model's citations                                                                        | Simplest                                                                            | Invented or wrong pages reach the user: the failure that costs trust in a bid                                  |
| **Quote-based citations**: the model quotes the exact sentence; the server checks it's a substring of a returned page | Proves the words exist on that page; allows highlighting the sentence in the viewer | Text extraction mangles whitespace and hyphenation, so matching needs fuzzing; longer outputs                  |
| **Entailment check**: a second model call (or NLI model) asks "does page X support claim Y?"                          | Catches real-but-irrelevant citations                                               | One more call per claim: slower and costlier; the checker can be wrong too                                     |
| **Structured output**: answer as JSON `{claims: [{text, sources}]}`                                                   | No parsing of markers; every claim must have a source field                         | Stiffer prose, harder to stream, Markdown inside JSON                                                          |
| **Provider-native citations** (search/file tools with built-in citations)                                             | Less code; spans maintained by the provider                                         | Ties the app to one vendor's retrieval, page numbers aren't guaranteed, and our hybrid search couldn't be used |
| **Retry on a dropped citation**: send the answer back asking for a fix                                                | Stricter: no uncited claim survives                                                 | Extra latency on exactly the answers that are already shaky; may loop                                          |

**Next steps:** make a dropped citation visible (a "not verified" mark on the claim, or one retry),
then add quote-based citations so the viewer can highlight the sentence. The current eval only checks
the expected page and facts; an LLM-judged "does the cited page support this claim" score would measure
the remaining risk.

---

## 2. Retrieval that suits tender documents

### In one minute

At upload, each PDF's text is extracted **page by page** and split into chunks that never cross a page,
so every passage knows its page and can be cited. A search runs two searches at once: **embeddings**
find passages that mean the same thing in other words ("hur länge gäller garantin" finds
"garantitid"), and **full-text search** finds exact terms that embeddings blur (AMA codes, "AFC.511",
"sysselsättningskrav"). The two rankings are merged with **reciprocal rank fusion**: a passage ranked
high by either, or decently by both, comes out on top. The agent then reads full pages around the hits,
**at most 6 pages per call**, so a 127-page bill of quantities never floods the model's context.

```mermaid
flowchart LR
  subgraph upload["At upload"]
    p["PDF"] --> t["Text per page"] --> c["Chunks within each page<br/>≤ 1,800 chars"] --> e["Embeddings"]
  end
  subgraph search["Each search"]
    q["Query"] --> v["Vector search<br/>(meaning)"]
    q --> k["Full-text search<br/>(exact terms)"]
    v --> f["Reciprocal rank fusion"]
    k --> f
    f --> top["Top 8 passages<br/>with page numbers"]
  end
  e --> v
  c --> k
  top --> read["Agent reads full pages<br/>≤ 6 per call"]
```

### How it works: ingestion

[`src/server/ingest/Ingest.ts`](../src/server/ingest/Ingest.ts) runs once per file, on the server, in
parallel across the files of a project:

```mermaid
flowchart TD
  up["Upload stored in Convex file storage"] --> ext["unpdf: extract text per page<br/>(mergePages: false)"]
  ext --> norm["normalizeText: line endings, runs of spaces,<br/>at most one blank line"]
  norm --> pagesT[("pages table:<br/>full text per page")]
  norm --> chunk["chunkPages: split each page on its own"]
  chunk --> emb["Embeddings: text-embedding-3-small,<br/>1536 dims, batches of 96"]
  emb --> chunksT[("chunks table: text, page, embedding<br/>vector index + full-text index,<br/>both filterable by jobId")]
  up --> name["parseFilename → code, title, revision date"] --> docsT[("documents table")]
```

**Chunking** ([`src/domain/Chunking.ts`](../src/domain/Chunking.ts), pure and tested):

1. Each page is chunked separately, so a chunk never spans two pages. Page numbers come from the PDF's
   page order, which is what the viewer's `#page=` uses.
2. A page splits into paragraphs on blank lines. A paragraph longer than the limit is cut at the last
   sentence end (`. ` or a line break) in the second half of the window, or else at the last space.
3. Paragraphs are packed into chunks of at most **1,800 characters**. Each new chunk on a page starts
   with the last **200 characters** of the previous one, cut at a word boundary, so a sentence on a
   chunk boundary is found whole.

The full page text is kept as well (`pages` table): search finds chunks, but `read_pages` returns whole
pages, so the model reads complete tables and sections.

### How it works: a search

Convex offers vector search only in **actions**, while full-text search is a database query, which an
action can't run directly. So a search takes two steps ([`Retriever.ts`](../src/server/retrieval/Retriever.ts),
[`DocumentQueries.ts`](../src/server/documents/DocumentQueries.ts) `searchChunks`):

```mermaid
sequenceDiagram
  autonumber
  participant Ag as Agent (tool call)
  participant R as Retriever (in the action)
  participant O as OpenAI embeddings
  participant V as Convex vector index
  participant Q as Query documents.search
  participant F as Convex full-text index

  Ag->>R: search("vite vid försening")
  R->>R: current project (jobId)
  R->>O: embed the query
  O-->>R: 1536-dim vector
  R->>V: 24 nearest chunks, filtered to jobId
  V-->>R: ranked chunk ids
  R->>Q: query text + vector ranking
  Q->>F: search "vite vid försening", filtered to jobId, take 24
  F-->>Q: ranked chunk ids
  Q->>Q: fuseRankings([vector, keyword]), k = 60
  Q->>Q: load chunks in fused order until 8 hits
  Q-->>Ag: documentId, filename, page, isLatest, text
```

**Reciprocal rank fusion** ([`src/domain/Retrieval.ts`](../src/domain/Retrieval.ts)). Each list
contributes `1 / (k + rank)` per chunk, with rank starting at 1 and `k = 60`; a chunk's scores add up
across lists. Only positions count, never the raw scores, which is why it works without calibration:
cosine similarity and full-text relevance aren't on comparable scales.

| Chunk | Vector rank | Full-text rank | Score                | Fused |
| ----- | ----------- | -------------- | -------------------- | ----- |
| A     | 1           | 3              | 1/61 + 1/63 = 0.0323 | 1st   |
| B     | 2           | 2              | 1/62 + 1/62 = 0.0323 | 2nd   |
| C     | not found   | 1              | 1/61 = 0.0164        | 3rd   |
| D     | 3           | not found      | 1/63 = 0.0159        | 4th   |

A chunk both searches agree on beats a chunk only one of them loves. With `k = 60` the difference
between ranks 1 and 5 is small, so neither list dominates.

**Bounded reading.** `read_pages` reads consecutive pages and clamps the range on the server:
`first = max(1, first_page)`, `last = min(max(first, last_page), first + 5)`. The model is told the
limit in the tool's description; asking for more just returns six pages, so the model can't flood its
context by accident. The worst case per answer is 10 steps × 6 pages. The first version read whole
documents (`read_document`); one read of a 127-page mängdbeskrivning filled the context and slowed
every later step.

**Scoping.** Both indexes filter on `jobId`, the current project's ingest job, so a replaced project's
chunks are never found, even before they're deleted in the background.

### Trade-offs

| Decision                                  | Why                                                                                        | Cost                                                                                                                               |
| ----------------------------------------- | ------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------- |
| Chunks never cross pages                  | Every hit has one page to cite and open                                                    | A paragraph or table that continues on the next page is split; the prompt and tool description ask the model to read the next page |
| 1,800 chars, 200 overlap                  | About a section clause of AF; fits several hits in one tool result (8 × 1,800 ≈ 14k chars) | Not tuned by experiment; tiny chunks would be more precise, larger ones carry more context                                         |
| Keep full pages besides chunks            | Search with small units, read with complete ones                                           | Text stored twice (pages and chunks)                                                                                               |
| Hybrid search with RRF                    | Tender text mixes prose and exact identifiers; RRF needs no score calibration or training  | Two index lookups and an embedding call per search (~hundreds of ms); `k` and candidate counts are defaults, not tuned             |
| Top 8 from 24 candidates per list         | Enough variety for the model to pick from; small tool results                              | A relevant chunk ranked 25th in both lists is missed; the agent compensates by searching again with other words (prompted)         |
| The agent decides what to search and read | Follows references ("se AFC.511"), retries with Swedish terms, reads around hits           | Several model calls per answer: slower and costlier than one retrieval + one answer                                                |
| ≤ 6 pages per read                        | Predictable context size and cost per step                                                 | Long tables take several calls                                                                                                     |
| `text-embedding-3-small`                  | Cheap, fast, handles Swedish reasonably                                                    | `-large` or a Nordic-tuned model might rank better; not measured                                                                   |

### Alternatives

| Alternative                                                                       | Pros                                                 | Cons                                                                                                                    |
| --------------------------------------------------------------------------------- | ---------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| **Whole documents in context** (the first version)                                | No retrieval errors; simplest                        | 28 documents, some over 100 pages: exceeds or crowds the context, slow and expensive per question                       |
| **Vector search only**                                                            | One index, one call                                  | Misses exact codes and rare terms (AMA codes, section numbers, product names), which tenders are full of                |
| **Full-text only** (BM25-style)                                                   | Exact, explainable, no embedding cost                | Misses paraphrases and synonyms; Swedish compounds and inflections ("garantitiden", "garantitid") hurt                  |
| **Weighted score fusion** (α·vector + (1−α)·text)                                 | Can lean on one signal                               | Needs normalized scores and a tuned α; RRF works out of the box                                                         |
| **Re-ranking** with a cross-encoder or an LLM                                     | Usually the biggest quality gain after hybrid search | Extra latency and cost per search; another model to host or pay for. First on the list once evals show retrieval misses |
| **Structure-aware chunking** (by AF clause codes like AFC.511, tables kept whole) | Chunks that match how people refer to the text       | Needs layout analysis per document type; PDFs from different authors vary                                               |
| **Classic RAG**: retrieve once, answer once                                       | One model call: fast and cheap                       | Can't follow references or retry a thin search; worse on multi-part questions                                           |
| **Dedicated search engine** (Elastic, Typesense, pgvector)                        | Swedish analyzers, stemming, tuning knobs            | Another service to run and keep in sync; Convex's built-in indexes were enough here                                     |

**Next steps:** measure retrieval separately from answers (recall@8 of the expected page for each
eval question), then try re-ranking and a Swedish-aware full-text setup, and keep whatever moves recall.
Scanned PDFs have no text layer and would need OCR; drawings (ritningar) carry most of their content
graphically, which text search can't reach.

---

## 3. Revisions and change memos

### In one minute

FFU packages are revised during the tender: a section is reissued as "…rev. 2025-05-13", and change
memos (KFU 1, KFU 2) describe what changed. Answering from an outdated version is a costly mistake in a
bid. At upload, each **filename is parsed** into its section code, title and revision date. Within a
section, the newest revision is current and older ones are **superseded**. The model sees this in its
document list and in every search hit; the UI groups revisions and marks the old ones. The prompt tells
the model to **check the change memos** when a requirement may have changed, to prefer the latest
revision, and to say so when sources conflict. Asked whether 10.1's quantities changed, the agent read
the old and the revised pages and the memo, and compared them.

```mermaid
flowchart LR
  f["Filenames"] --> parse["parseFilename:<br/>kind, code, title, date"]
  parse --> group["Group by section code"]
  group --> latest["Newest date = current<br/>others = superseded"]
  latest --> prompt["System prompt: document list<br/>with SUPERSEDED flags"]
  latest --> hits["Search hits carry isLatest"]
  latest --> ui["Document list: revisions grouped,<br/>superseded struck through"]
  memo["KFU memos"] --> prompt
  prompt --> agent["Agent prefers latest,<br/>checks memos, flags conflicts"]
  hits --> agent
```

### How it works

**Parsing filenames** ([`src/domain/FfuDocument.ts`](../src/domain/FfuDocument.ts), table-tested on the
package's real filenames). Names are first normalized to Unicode NFC: macOS uploads them decomposed
(NFD), so "Sysselsättningskrav" would never match.

```mermaid
flowchart TD
  n["Filename, normalized to NFC,<br/>extension removed"] --> memo{"Starts with KFU + number?"}
  memo -- yes --> m["kind: changeMemo<br/>code: KFU 2<br/>date: trailing YYYY-MM-DD"]
  memo -- no --> rev["Strip a trailing 'rev. YYYY-MM-DD'<br/>(the revision date)"]
  rev --> sec{"Starts with a section code<br/>like 10.1 or 6.3?"}
  sec -- yes --> s["kind: section<br/>code + title + revision date"]
  sec -- no --> o["kind: other<br/>title = the name"]
```

| Filename                                                              | kind       | code  | title                                    | revisedOn  |
| --------------------------------------------------------------------- | ---------- | ----- | ---------------------------------------- | ---------- |
| `09.1 AF Ekalunds Industriområde.pdf`                                 | section    | 09.1  | AF Ekalunds Industriområde               | –          |
| `10.1 - Ej prissatt mängdbeskrivning Mark och VA rev. 2025-05-13.pdf` | section    | 10.1  | Ej prissatt mängdbeskrivning Mark och VA | 2025-05-13 |
| `KFU 2 Ändrings PM 2025-05-21.pdf`                                    | changeMemo | KFU 2 | Ändrings PM                              | 2025-05-21 |
| `Eka 3-3 3-6 Dispens odlingsröse.pdf`                                 | other      | –     | Eka 3-3 3-6 Dispens odlingsröse          | –          |

**Deciding what's current** (`latestRevisions`). Documents are grouped by `revisionKey`: `section:<code>`
for sections, kind plus code or title for the rest. In each group the document with the latest
`revisedOn` wins; an undated original sorts before any dated revision. Example from the package:

```mermaid
flowchart LR
  a["6.3 Avsteg MER Anläggning 23.pdf<br/>no date: superseded"]:::old
  b["… rev. 2025-05-13.pdf<br/>superseded"]:::old
  c["… rev. 2025-05-21.pdf<br/>current (isLatest)"]:::current
  a -- "replaced by" --> b -- "replaced by" --> c
  classDef old fill:#fff4e5,stroke:#b54708,color:#93370d
  classDef current fill:#e8f0fb,stroke:#1d4f91,color:#1d4f91
```

`isLatest` is computed when documents are listed, from the stored filename fields, so it is always
consistent with the documents of the current project and needs no migration if the rule changes.

**Where the model sees it** (`systemPrompt` in `ChatAgent.ts`):

```text
Documents (id: filename):
k57…: 10.1 - Ej prissatt mängdbeskrivning Mark och VA.pdf (127 pages, SUPERSEDED by a newer revision)
k58…: 10.1 - Ej prissatt mängdbeskrivning Mark och VA rev. 2025-05-13.pdf (127 pages, revised 2025-05-13)
k59…: KFU 1 Ändrings PM 2025-05-13.pdf (1 pages, revised 2025-05-13)
```

plus the instruction: _"Change memos (Ändrings-PM, KFU) amend earlier documents: check them when a
requirement may have changed, and prefer the latest revision over superseded ones. Say so when sources
conflict."_ Every search hit also carries `isLatest`, so a hit from an old revision is recognisable even
when the model didn't look at the list.

**Superseded documents stay searchable on purpose.** They aren't filtered out or down-ranked: "what
changed in 10.1?" needs the old version. The model gets the flag and decides.

**The 10.1 example.** On the real FFU, asked whether 10.1's quantities changed, the agent compared the
old and the revised pages and the change memo. The sequence below shows the shape of that run; the
exact queries and pages vary from run to run:

```mermaid
sequenceDiagram
  autonumber
  participant U as User
  participant A as Agent
  participant T as Tools
  U->>A: Did the excavation quantities in 10.1 change?
  A->>T: search_documents("schaktmassor mängd 10.1")
  T-->>A: hits from both 10.1 versions (isLatest true / false)
  A->>T: search_documents("KFU ändring mängdbeskrivning")
  T-->>A: the change memo's page
  A->>T: read_pages(old 10.1, around the hit)
  A->>T: read_pages(revised 10.1, same pages)
  A->>T: read_pages(the memo, its page)
  T-->>A: full pages
  A-->>U: What differs between old and revised, cited per page, and what the memo says [1][2][3]
```

**In the UI** ([`DocumentList.ts`](../src/web/documents/components/DocumentList.ts),
`groupDocuments` in [`Document.ts`](../src/domain/Document.ts)): change memos come first under
"Ändrings-PM"; sections are ordered by code; a section with several revisions gets a heading, its
revisions listed newest first, and superseded ones struck through with a "Superseded" badge.

### Trade-offs

| Decision                                 | Why                                                                              | Cost                                                                                                                                              |
| ---------------------------------------- | -------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| Revisions from **filenames**             | The package names its files consistently; deterministic, instant, free, testable | Depends on naming conventions. Another client's package may need new patterns; unknown names fall back to "other" and are never marked superseded |
| Group sections by **code** alone         | Titles of revisions sometimes differ slightly                                    | Two different documents sharing a code would be treated as revisions of each other                                                                |
| Same date or no date in a group          | Rare in practice                                                                 | The winner is arbitrary; nothing tells the user                                                                                                   |
| **Flag**, don't filter or down-rank      | "What changed?" questions need old versions; the model can reason about the flag | The model could still quote an old revision; mitigated by the prompt and the flag on every hit, not enforced                                      |
| Memos found by **search and the prompt** | No structured link needed; memos are short and the agent reads them whole        | Nothing _guarantees_ the agent checks a memo for every question. It's an instruction, measured by the eval case on KFU 2                          |
| Comparison by the agent, page by page    | Works for any kind of change, with no diff tooling                               | Costs several reads; a long changed table is compared by the model, which can miss a line                                                         |

### Alternatives

| Alternative                                                                                           | Pros                                                                          | Cons                                                                                          |
| ----------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| **Read revision info from the documents** (title block: "Datum", "Ändringsdatum"), by rules or an LLM | Works regardless of filenames; title blocks are standard on Swedish FFU pages | Layout varies; an LLM extraction costs money and can be wrong, so it still needs checking     |
| **Index only the latest revision**                                                                    | The model can't cite outdated text                                            | Can't answer "what changed?"; loses the audit trail                                           |
| **Down-rank superseded hits** in search                                                               | Pushes current text first without hiding the old                              | Hides the old version exactly when it's being asked about; ranking tweaks are hard to explain |
| **Link memos to sections**: extract "KFU 1 changes 10.1 p. 12" at ingest                              | The agent (or UI) can show "changed by KFU 1" on every affected page          | An extraction step per memo, and its own errors; worth it once there are many memos           |
| **Diff revisions at ingest** (text diff per page, pages aligned)                                      | Precise "what changed" lists, shown in the UI without asking                  | Page shifts break naive alignment; table text diffs are noisy                                 |
| **Let the user mark versions** at upload                                                              | Always right when the user knows                                              | More work at upload; users upload packages as they get them                                   |

**Next steps:** read the title block's revision date to confirm or correct the filename, link
change memos to the sections they amend, and show "changed by KFU n" on affected documents. Project
management (adding files to an existing project, as the README's next steps describe) makes this more
important: a newly added revision should flag earlier answers that relied on the old one.

---

## Frequently asked questions

**How is answer quality checked?**
Two layers. In the product, every claim cites a page, and citations to pages the model never retrieved
are removed; the reader can check any claim with one click. Offline, 10 golden questions written from
the PDFs by hand (expected file, page and key facts, plus one question that must be declined) run
through the real pipeline with `npm run eval`. The last full runs scored 10/10; an earlier miss (a date
"not found" from an excerpt that stopped just before it) led to the read-before-asserting rule. Ten
questions is a small sample; it catches regressions, it isn't a quality guarantee.

**Can the model still hallucinate?**
Yes, in the claim, not in the source. It can cite a real page that doesn't say what it claims; the
check proves the page was retrieved, not that it supports the claim. The remedies are an entailment
check or quote-based citations (see Alternatives in part 1).

**Why not put all documents in the context, given today's long context windows?**
The first version read whole documents. It worked for small files and failed on the 127-page ones:
slow, expensive per question, and quality drops as the context fills with irrelevant pages. Retrieval
keeps each step small and makes the citations precise.

**Why hybrid search rather than vector search alone?**
Tender documents are full of exact identifiers (AMA code references, clause numbers like AFC.511,
product names) that embeddings blur, and of paraphrases that keyword search misses. Running both and
fusing the rankings handles both kinds of question; RRF needs no tuning because it only uses ranks.

**Why is the RRF constant k = 60?**
It's the standard value from the original RRF paper (Cormack et al., 2009) and works well without
tuning. It flattens the curve so that agreement between the two searches matters more than one
search's first place. It hasn't been tuned; tuning it only makes sense once a retrieval eval is in place.

**What happens when a table continues on the next page?**
Chunks don't cross pages, but `read_pages` reads consecutive pages, and its description gives exactly
that example; the agent reads the next page.

**What happens when filenames don't follow the expected pattern?**
They're parsed as "other": still searchable and citable, just never grouped or flagged as superseded.
The fix is reading the revision date from the title block (part 3, Alternatives).

**Why are superseded documents still searchable?**
Questions about changes need them, and an FFU's history matters in a bid. The model gets the flag on
every hit and is told to prefer the latest version and to say when sources conflict.

**What does an answer cost, and how long does it take?**
A few model steps: some searches (one embedding call each) and page reads, then the answer. In the
last three full eval runs (30 answers) an answer took 10 seconds at the median, between 6 and 16
seconds. The step limit (10) and the page cap (6 per read) bound the worst case. Meanwhile the user sees
each step (what is searched, which pages are read) and then the text as it is written, with chips that
are verified as they appear ([ADR 0015](adr/0015-streaming-answers-through-drafts.md)).

**How is this tested without calling OpenAI?**
Citations, chunking, fusion and filename parsing are pure functions with table tests on real
filenames. The agent loop runs against a scripted model (`ScriptedLanguageModel`) with in-memory
search and storage, including a test where the model cites a page it never saw and the citation is
dropped. Only `npm run eval` calls the real model.

---

## Quick reference

| Constant                   | Value                               | Where                                         |
| -------------------------- | ----------------------------------- | --------------------------------------------- |
| Chunk size / overlap       | 1,800 / 200 characters              | `src/domain/Chunking.ts`                      |
| Embedding model            | `text-embedding-3-small`, 1536 dims | `src/server/ai/OpenAi.ts`, `convex/schema.ts` |
| Embedding batch            | 96 texts                            | `src/server/ai/Embeddings.ts`                 |
| Candidates per search list | 24 vector + 24 full-text            | `Retriever.ts`, `DocumentQueries.ts`          |
| RRF constant `k`           | 60                                  | `src/domain/Retrieval.ts`                     |
| Hits returned per search   | 8                                   | `Retriever.ts` (`SEARCH_LIMIT`)               |
| Pages per `read_pages`     | ≤ 6                                 | `ChatAgent.ts` (`MAX_PAGES_PER_READ`)         |
| Model steps per answer     | ≤ 10                                | `ChatAgent.ts` (`MAX_TOOL_STEPS`)             |
| Chat model                 | `gpt-5.4` (`OPENAI_MODEL`)          | `src/server/ai/OpenAi.ts`                     |
| Citation marker            | `[[documentId:page]]` → `[n]`       | `src/domain/Citations.ts`                     |
