# 0008. Hybrid retrieval fused with reciprocal rank fusion

- Status: Accepted
- Date: 2026-12-05

## Context

Questions about tenders mix paraphrase ("when must the work be done?") with exact identifiers: AMA codes such as
`AFC.47`, document numbers, Swedish compounds such as "sysselsättningskrav". Embeddings find paraphrases but blur
exact tokens; full-text search finds exact tokens but misses paraphrases. Their scores (cosine similarity, text
relevance) are on incomparable scales. In Convex, vector search runs only in actions and full-text search only in
queries.

## Decision

- `Retriever.search` (`src/server/retrieval/Retriever.ts`) embeds the query and runs a vector search over the
  current job's chunks (`VECTOR_CANDIDATES`), then calls `documents.search`.
- `searchChunks` (`src/server/documents/DocumentQueries.ts`) runs a full-text search (`SEARCH_CANDIDATES`), fuses
  both rankings with `fuseRankings`, and returns the top `SEARCH_LIMIT` chunks as `SearchHit`s with document,
  page, `isLatest` and text.
- `fuseRankings` (`src/domain/Retrieval.ts`) is reciprocal rank fusion: an id scores the sum of `1 / (k + rank)`
  over the lists it appears in, with `RRF_K = 60`. Agreement between lists beats a high rank in one. Ties keep
  first-seen order, so results are deterministic.
- Superseded revisions are returned too, flagged with `isLatest: false` ([ADR 0010](0010-revisions-from-filenames.md)).

## Consequences

- Rank-based fusion needs no score normalization or weights to tune.
- Hits are chunk-level: two hits may come from the same page.
- Full-text search is word-based and does not split Swedish compounds; embeddings partly cover that gap.
- `src/domain/Retrieval.test.ts` covers fusion; the agent tests use `Retriever.layerMemory`.
