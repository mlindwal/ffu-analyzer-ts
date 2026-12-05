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
import { fuseRankings, type SearchHit } from '#domain/Retrieval'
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

/** The current job's documents with their `isLatest` flag, sorted by filename. */
const currentDocuments = (ctx: ConvexQueryCtx) =>
  Effect.gen(function* () {
    const job = yield* currentJob(ctx)
    if (job === null) return { job, documents: [] }
    const docs = yield* Effect.promise(() =>
      ctx.db
        .query('documents')
        .withIndex('by_job', (q) => q.eq('jobId', job._id))
        .collect(),
    )
    const latest = new Set(latestRevisions(docs.map(toRef)).map((ref) => ref.filename))
    const documents = docs
      .map(
        (doc): DocumentSummary => ({
          id: doc._id,
          pageCount: doc.pageCount,
          isLatest: latest.has(doc.filename),
          ...toRef(doc),
        }),
      )
      .sort((a, b) => a.filename.localeCompare(b.filename, 'sv', { numeric: true }))
    return { job, documents }
  })

export const listDocuments: Effect.Effect<ReadonlyArray<DocumentSummary>, never, QueryCtx> = Effect.gen(function* () {
  const ctx = yield* QueryCtx
  return (yield* currentDocuments(ctx)).documents
})

export const currentJobId: Effect.Effect<Id<'ingestJobs'> | null, never, QueryCtx> = Effect.gen(function* () {
  const ctx = yield* QueryCtx
  return (yield* currentJob(ctx))?._id ?? null
})

/** Chunks fetched per search list before fusion. */
export const SEARCH_CANDIDATES = 24

/**
 * Hybrid search: fuses the action's vector hits (best first) with a full-text search
 * over the current job's chunks, and returns the top `limit` as page-level hits.
 */
export const searchChunks = Effect.fn('DocumentQueries.searchChunks')(function* (input: {
  readonly query: string
  readonly vectorHits: ReadonlyArray<Id<'chunks'>>
  readonly limit: number
}) {
  const ctx = yield* QueryCtx
  const { job, documents } = yield* currentDocuments(ctx)
  if (job === null) return []
  const keywordHits = yield* Effect.promise(() =>
    ctx.db
      .query('chunks')
      .withSearchIndex('by_text', (q) => q.search('text', input.query).eq('jobId', job._id))
      .take(SEARCH_CANDIDATES),
  )
  const byId = new Map(documents.map((doc) => [doc.id, doc]))
  const ranked = fuseRankings([input.vectorHits, keywordHits.map((chunk) => chunk._id)])
  const hits: Array<SearchHit> = []
  for (const chunkId of ranked) {
    if (hits.length >= input.limit) break
    const chunk = yield* Effect.promise(() => ctx.db.get(chunkId))
    const doc = chunk === null ? undefined : byId.get(chunk.documentId)
    if (chunk === null || doc === undefined) continue
    hits.push({
      documentId: doc.id,
      filename: doc.filename,
      page: chunk.page,
      isLatest: doc.isLatest,
      text: chunk.text,
    })
  }
  return hits
})

/** Pages `first..last` of a document in the current job, or null when `documentId` is not one. */
export const findPages = Effect.fn('DocumentQueries.findPages')(function* (input: {
  readonly documentId: string
  readonly first: number
  readonly last: number
}) {
  const ctx = yield* QueryCtx
  const id = ctx.db.normalizeId('documents', input.documentId)
  const job = yield* currentJob(ctx)
  const doc = id === null ? null : yield* Effect.promise(() => ctx.db.get(id))
  if (doc === null || job === null || doc.jobId !== job._id) return null
  const pages = yield* Effect.promise(() =>
    ctx.db
      .query('pages')
      .withIndex('by_document_page', (q) =>
        q.eq('documentId', doc._id).gte('page', input.first).lte('page', input.last),
      )
      .collect(),
  )
  return {
    filename: doc.filename,
    pageCount: doc.pageCount,
    pages: pages.map(({ page, text }): PageText => ({ page, text })),
  }
})

export const fileUrl = Effect.fn('DocumentQueries.fileUrl')(function* (documentId: string) {
  const ctx = yield* QueryCtx
  const id = ctx.db.normalizeId('documents', documentId)
  const [doc, job] = yield* Effect.all([
    id === null ? Effect.succeed(null) : Effect.promise(() => ctx.db.get(id)),
    currentJob(ctx),
  ])
  if (doc === null || job === null || doc.jobId !== job._id) return null
  return yield* Effect.promise(() => ctx.storage.getUrl(doc.file))
})

/** `FfuDocumentRef` as stored: the revision date is a plain string in Convex. */
export type StoredRef = Omit<FfuDocumentRef, 'revisedOn'> & { readonly revisedOn: string | null }

/** Creates the document row, or returns null when `jobId` is no longer the current job. */
export const createDocument = Effect.fn('DocumentQueries.createDocument')(function* (input: {
  readonly jobId: Id<'ingestJobs'>
  readonly ref: StoredRef
  readonly pageCount: number
  readonly file: Id<'_storage'>
}) {
  const ctx = yield* MutationCtx
  const job = yield* currentJob(ctx)
  if (job?._id !== input.jobId) return null
  return yield* Effect.promise(() =>
    ctx.db.insert('documents', { jobId: input.jobId, pageCount: input.pageCount, file: input.file, ...input.ref }),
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
  if (doc !== null) {
    const file = yield* Effect.promise(() => ctx.db.system.get(doc.file))
    if (file !== null) yield* Effect.promise(() => ctx.storage.delete(doc.file))
    yield* Effect.promise(() => ctx.db.delete(documentId))
  }
  return true
})

export const generateUploadUrl: Effect.Effect<string, never, MutationCtx> = Effect.gen(function* () {
  const ctx = yield* MutationCtx
  return yield* Effect.promise(() => ctx.storage.generateUploadUrl())
})
