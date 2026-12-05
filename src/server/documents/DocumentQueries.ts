/**
 * Database-side document operations, run inside Convex queries and mutations
 * (see `convex/documents.ts`). Actions reach these through `DocumentStore`.
 *
 * Convex database and storage calls only fail on infrastructure problems,
 * which Convex retries or reports itself, so they run as `Effect.promise`
 * (a rejection is a defect, not a domain error).
 */

import { Effect } from 'effect'
import type { DocumentSummary } from '#domain/Document'
import type { Id } from '../../../convex/_generated/dataModel.js'
import { MutationCtx, QueryCtx } from '../convex/ConvexCtx.ts'

export const listDocuments: Effect.Effect<ReadonlyArray<DocumentSummary>, never, QueryCtx> = Effect.gen(function* () {
  const ctx = yield* QueryCtx
  const docs = yield* Effect.promise(() => ctx.db.query('documents').collect())
  return docs
    .map((doc) => ({ id: doc._id, filename: doc.filename }))
    .sort((a, b) => a.filename.localeCompare(b.filename, 'sv'))
})

/** Storage id of a document's extracted text, or null when `documentId` is not a document. */
export const findTextFile = Effect.fn('DocumentQueries.findTextFile')(function* (documentId: string) {
  const ctx = yield* QueryCtx
  const id = ctx.db.normalizeId('documents', documentId)
  if (id === null) return null
  const doc = yield* Effect.promise(() => ctx.db.get(id))
  return doc?.text ?? null
})

export const insertDocument = Effect.fn('DocumentQueries.insertDocument')(function* (doc: {
  readonly filename: string
  readonly text: Id<'_storage'>
}) {
  const ctx = yield* MutationCtx
  return yield* Effect.promise(() => ctx.db.insert('documents', doc))
})

export const generateUploadUrl: Effect.Effect<string, never, MutationCtx> = Effect.gen(function* () {
  const ctx = yield* MutationCtx
  return yield* Effect.promise(() => ctx.storage.generateUploadUrl())
})

/** Delete every document and its extracted text. */
export const clearDocuments: Effect.Effect<void, never, MutationCtx> = Effect.gen(function* () {
  const ctx = yield* MutationCtx
  const docs = yield* Effect.promise(() => ctx.db.query('documents').collect())
  yield* Effect.forEach(
    docs,
    (doc) =>
      Effect.all([Effect.promise(() => ctx.storage.delete(doc.text)), Effect.promise(() => ctx.db.delete(doc._id))]),
    { discard: true },
  )
})
