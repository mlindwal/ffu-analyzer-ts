/**
 * Database-side document operations, run inside Convex queries and mutations
 * (see `convex/documents.ts`). Actions reach these through `DocumentStore`.
 *
 * Everything is scoped to the current ingest job (the newest `ingestJobs` row);
 * rows of older jobs are invisible here and deleted by `IngestQueries.cleanupStale`.
 *
 * Convex database and storage calls only fail on infrastructure problems,
 * which Convex retries or reports itself, so they run as `Effect.promise`
 * (a rejection is a defect, not a domain error).
 */

import { Effect, Option, Schema } from 'effect'
import type { PageText } from '#domain/Chunking'
import type { DocumentSummary } from '#domain/Document'
import { type FfuDocumentRef, IsoDate, latestRevisions } from '#domain/FfuDocument'
import type { Doc, Id } from '../../../convex/_generated/dataModel.js'
import type { QueryCtx as ConvexQueryCtx } from '../../../convex/_generated/server.js'
import { MutationCtx, QueryCtx } from '../convex/ConvexCtx.ts'

/** Rows deleted per mutation when removing data in batches (chunks carry ~12 KB of embedding each). */
export const DELETE_BATCH = 100

export const currentJob = (ctx: ConvexQueryCtx) =>
  Effect.promise(() => ctx.db.query('ingestJobs').order('desc').first())

const decodeIsoDate = Schema.decodeUnknownOption(IsoDate)

const toRef = (doc: Doc<'documents'>): FfuDocumentRef => ({
  filename: doc.filename,
  kind: doc.kind,
  code: doc.code,
  title: doc.title,
  revisedOn: Option.getOrNull(decodeIsoDate(doc.revisedOn)),
})

export const listDocuments: Effect.Effect<ReadonlyArray<DocumentSummary>, never, QueryCtx> = Effect.gen(function* () {
  const ctx = yield* QueryCtx
  const job = yield* currentJob(ctx)
  if (job === null) return []
  const docs = yield* Effect.promise(() =>
    ctx.db
      .query('documents')
      .withIndex('by_job', (q) => q.eq('jobId', job._id))
      .collect(),
  )
  const latest = new Set(latestRevisions(docs.map(toRef)).map((ref) => ref.filename))
  return docs
    .map((doc) => ({ id: doc._id, pageCount: doc.pageCount, isLatest: latest.has(doc.filename), ...toRef(doc) }))
    .sort((a, b) => a.filename.localeCompare(b.filename, 'sv', { numeric: true }))
})

/** Pages of a document in the current job, or null when `documentId` is not one. */
export const findPages = Effect.fn('DocumentQueries.findPages')(function* (documentId: string) {
  const ctx = yield* QueryCtx
  const id = ctx.db.normalizeId('documents', documentId)
  const job = yield* currentJob(ctx)
  const doc = id === null ? null : yield* Effect.promise(() => ctx.db.get(id))
  if (doc === null || job === null || doc.jobId !== job._id) return null
  const pages = yield* Effect.promise(() =>
    ctx.db
      .query('pages')
      .withIndex('by_document_page', (q) => q.eq('documentId', doc._id))
      .collect(),
  )
  return pages.map(({ page, text }): PageText => ({ page, text }))
})

/** `FfuDocumentRef` as stored: the revision date is a plain string in Convex. */
export type StoredRef = Omit<FfuDocumentRef, 'revisedOn'> & { readonly revisedOn: string | null }

/** Creates the document row, or returns null when `jobId` is no longer the current job. */
export const createDocument = Effect.fn('DocumentQueries.createDocument')(function* (input: {
  readonly jobId: Id<'ingestJobs'>
  readonly ref: StoredRef
  readonly pageCount: number
}) {
  const ctx = yield* MutationCtx
  const job = yield* currentJob(ctx)
  if (job?._id !== input.jobId) return null
  return yield* Effect.promise(() =>
    ctx.db.insert('documents', { jobId: input.jobId, pageCount: input.pageCount, ...input.ref }),
  )
})

/** Whether `documentId` exists and belongs to the current job (writes for a replaced job are refused). */
const isCurrentDocument = (ctx: ConvexQueryCtx, documentId: Id<'documents'>) =>
  Effect.gen(function* () {
    const [doc, job] = yield* Effect.all([Effect.promise(() => ctx.db.get(documentId)), currentJob(ctx)])
    return doc !== null && job !== null && doc.jobId === job._id
  })

export const addPages = Effect.fn('DocumentQueries.addPages')(function* (input: {
  readonly documentId: Id<'documents'>
  readonly pages: ReadonlyArray<PageText>
}) {
  const ctx = yield* MutationCtx
  if (!(yield* isCurrentDocument(ctx, input.documentId))) return false
  yield* Effect.forEach(
    input.pages,
    (page) => Effect.promise(() => ctx.db.insert('pages', { documentId: input.documentId, ...page })),
    { discard: true },
  )
  return true
})

export const addChunks = Effect.fn('DocumentQueries.addChunks')(function* (input: {
  readonly jobId: Id<'ingestJobs'>
  readonly documentId: Id<'documents'>
  readonly chunks: ReadonlyArray<{
    readonly page: number
    readonly ordinal: number
    readonly text: string
    readonly embedding: ReadonlyArray<number>
  }>
}) {
  const ctx = yield* MutationCtx
  if (!(yield* isCurrentDocument(ctx, input.documentId))) return false
  yield* Effect.forEach(
    input.chunks,
    (chunk) =>
      Effect.promise(() =>
        ctx.db.insert('chunks', {
          jobId: input.jobId,
          documentId: input.documentId,
          ...chunk,
          embedding: [...chunk.embedding],
        }),
      ),
    { discard: true },
  )
  return true
})

/**
 * Deletes up to `DELETE_BATCH` rows of a document (chunks, then pages, then the
 * document itself). Returns true once the document is fully gone.
 */
export const deleteDocumentBatch = Effect.fn('DocumentQueries.deleteDocumentBatch')(function* (
  documentId: Id<'documents'>,
) {
  const ctx = yield* MutationCtx
  const chunks = yield* Effect.promise(() =>
    ctx.db
      .query('chunks')
      .withIndex('by_document', (q) => q.eq('documentId', documentId))
      .take(DELETE_BATCH),
  )
  const pages =
    chunks.length > 0
      ? []
      : yield* Effect.promise(() =>
          ctx.db
            .query('pages')
            .withIndex('by_document_page', (q) => q.eq('documentId', documentId))
            .take(DELETE_BATCH),
        )
  yield* Effect.forEach([...chunks, ...pages], (row) => Effect.promise(() => ctx.db.delete(row._id)), {
    discard: true,
  })
  if (chunks.length > 0 || pages.length > 0) return false
  const doc = yield* Effect.promise(() => ctx.db.get(documentId))
  if (doc !== null) yield* Effect.promise(() => ctx.db.delete(documentId))
  return true
})

export const generateUploadUrl: Effect.Effect<string, never, MutationCtx> = Effect.gen(function* () {
  const ctx = yield* MutationCtx
  return yield* Effect.promise(() => ctx.storage.generateUploadUrl())
})
