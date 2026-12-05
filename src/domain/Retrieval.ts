import { Schema } from 'effect'

/** One retrieved chunk, as the model sees it in `search_documents` results. */
export const SearchHit = Schema.Struct({
  documentId: Schema.String,
  filename: Schema.String,
  page: Schema.Number,
  /** False when a newer revision of the document exists (see `latestRevisions`). */
  isLatest: Schema.Boolean,
  text: Schema.String,
})
export type SearchHit = typeof SearchHit.Type

/** The usual constant for reciprocal rank fusion; dampens the advantage of the very top ranks. */
export const RRF_K = 60

/**
 * Reciprocal rank fusion: merges ranked lists of ids (best first) into one ranking.
 * An id scores Σ 1 / (k + rank) over the lists it appears in, so agreement between
 * lists (e.g. vector and keyword search) beats a high rank in just one. Ties keep
 * first-seen order, so the result is deterministic.
 */
export const fuseRankings = <Id>(rankings: ReadonlyArray<ReadonlyArray<Id>>, k = RRF_K): Array<Id> => {
  const scores = new Map<Id, number>()
  for (const ranking of rankings) {
    ranking.forEach((id, rank) => {
      scores.set(id, (scores.get(id) ?? 0) + 1 / (k + rank + 1))
    })
  }
  return [...scores.entries()].sort((a, b) => b[1] - a[1]).map(([id]) => id)
}
