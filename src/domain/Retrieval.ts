import { Schema } from 'effect'

export const SearchHit = Schema.Struct({
  documentId: Schema.String,
  filename: Schema.String,
  page: Schema.Number,
  isLatest: Schema.Boolean,
  text: Schema.String,
})
export type SearchHit = typeof SearchHit.Type

export const RRF_K = 60

export const fuseRankings = <Id>(rankings: ReadonlyArray<ReadonlyArray<Id>>, k = RRF_K): Array<Id> => {
  const scores = new Map<Id, number>()
  for (const ranking of rankings) {
    ranking.forEach((id, rank) => {
      scores.set(id, (scores.get(id) ?? 0) + 1 / (k + rank + 1))
    })
  }
  return [...scores.entries()].sort((a, b) => b[1] - a[1]).map(([id]) => id)
}
