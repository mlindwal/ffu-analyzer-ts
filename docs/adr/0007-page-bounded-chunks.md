# 0007. Extract per page and never let a chunk cross a page

- Status: Accepted
- Date: 2026-12-05

## Context

Answers must be checkable: every claim should point at a page the user can open. Retrieval works on chunks, so if a
chunk spans two pages, a hit cannot say which page holds the fact. Tender documents are dense: AF subsections,
tables that run over a page break, drawings without a text layer.

## Decision

- `PdfText.extractPages` extracts text per page (`unpdf` with `mergePages: false`), numbered from 1. Pages without
  a text layer are stored empty.
- `normalizeText` collapses extraction noise (runs of spaces, trailing spaces, three or more blank lines).
- `chunkPages` (`src/domain/Chunking.ts`) chunks each page on its own: paragraphs are packed up to
  `defaultChunkOptions.maxChars` (1800 characters); a longer paragraph is split at a sentence, else a word
  boundary; consecutive chunks of a page share up to `overlapChars` (200) so a sentence cut at a boundary is still
  found. A chunk never crosses a page boundary.
- Each chunk keeps its `page` and its `ordinal` within the document.

## Consequences

- Every search hit and every citation maps to exactly one page.
- A table or section that spans pages becomes several chunks; the agent reads neighbouring pages with `read_pages`.
- 1800/200 are reasonable defaults, not tuned values; the eval set ([ADR 0013](0013-golden-question-evals.md)) is how
  to tune them.
- Scanned pages yield no chunks until OCR is added.
- `src/domain/Chunking.test.ts` checks the page boundary, the size limit and the overlap, including a property test.
