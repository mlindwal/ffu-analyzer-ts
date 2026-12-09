import { Effect } from 'effect'
import type { IngestFileStatus, IngestProgress } from '#domain/Document'
import { internal } from '../../../convex/_generated/api.js'
import type { Id } from '../../../convex/_generated/dataModel.js'
import { deleteDrafts } from '../chat/ThreadQueries.ts'
import { MutationCtx, QueryCtx } from '../convex/ConvexCtx.ts'
import { currentJob, DELETE_BATCH, deleteDocumentBatch } from '../documents/DocumentQueries.ts'
import { deleteOverview, startWhenIngested } from '../overview/OverviewQueries.ts'

export const startJob = Effect.fn('IngestQueries.startJob')(function* (
  files: ReadonlyArray<{ readonly filename: string; readonly upload: Id<'_storage'> }>,
) {
  const ctx = yield* MutationCtx
  const jobId = yield* Effect.promise(() => ctx.db.insert('ingestJobs', { total: files.length }))
  yield* Effect.forEach(
    files,
    (file) =>
      Effect.gen(function* () {
        const fileId = yield* Effect.promise(() =>
          ctx.db.insert('ingestFiles', {
            jobId,
            filename: file.filename.normalize('NFC'),
            upload: file.upload,
            status: 'queued',
            error: null,
            documentId: null,
          }),
        )
        yield* Effect.promise(() => ctx.scheduler.runAfter(0, internal.ingest.processFile, { fileId }))
      }),
    { discard: true },
  )
  yield* Effect.promise(() => ctx.scheduler.runAfter(0, internal.ingestJobs.cleanupStale, {}))
  return jobId
})

export const findFile = Effect.fn('IngestQueries.findFile')(function* (fileId: Id<'ingestFiles'>) {
  const ctx = yield* QueryCtx
  const file = yield* Effect.promise(() => ctx.db.get(fileId))
  const job = yield* currentJob(ctx)
  if (file === null || job === null || file.jobId !== job._id) return null
  return { jobId: file.jobId, filename: file.filename, upload: file.upload }
})

export const setFileStatus = Effect.fn('IngestQueries.setFileStatus')(function* (
  fileId: Id<'ingestFiles'>,
  patch: {
    readonly status: IngestFileStatus
    readonly error: string | null
    readonly documentId: Id<'documents'> | null
  },
): Effect.fn.Return<void, never, MutationCtx> {
  const ctx = yield* MutationCtx
  const file = yield* Effect.promise(() => ctx.db.get(fileId))
  if (file === null) return
  yield* Effect.promise(() => ctx.db.patch(fileId, patch))
  if (patch.status === 'done' || patch.status === 'failed') yield* startWhenIngested(ctx, file.jobId)
})

export const progress: Effect.Effect<IngestProgress | null, never, QueryCtx> = Effect.gen(function* () {
  const ctx = yield* QueryCtx
  const job = yield* currentJob(ctx)
  if (job === null) return null
  const files = yield* Effect.promise(() =>
    ctx.db
      .query('ingestFiles')
      .withIndex('by_job', (q) => q.eq('jobId', job._id))
      .collect(),
  )
  return {
    jobId: job._id,
    total: job.total,
    files: files
      .map(({ filename, status, error }) => ({ filename, status, error }))
      .sort((a, b) => a.filename.localeCompare(b.filename, 'sv', { numeric: true })),
  }
})

export const cleanupStale: Effect.Effect<void, never, MutationCtx> = Effect.gen(function* () {
  const ctx = yield* MutationCtx
  const more = yield* cleanupStaleBatch
  if (more) yield* Effect.promise(() => ctx.scheduler.runAfter(0, internal.ingestJobs.cleanupStale, {}))
})

export const cleanupStaleBatch: Effect.Effect<boolean, never, MutationCtx> = Effect.gen(function* () {
  const ctx = yield* MutationCtx
  const current = yield* currentJob(ctx)
  const stale = yield* Effect.promise(() => ctx.db.query('ingestJobs').order('asc').first())
  if (stale === null || stale._id === current?._id) return false

  const doc = yield* Effect.promise(() =>
    ctx.db
      .query('documents')
      .withIndex('by_job', (q) => q.eq('jobId', stale._id))
      .first(),
  )
  if (doc !== null) {
    yield* deleteDocumentBatch(doc._id)
    return true
  }

  const thread = yield* Effect.promise(() =>
    ctx.db
      .query('threads')
      .withIndex('by_job', (q) => q.eq('jobId', stale._id))
      .first(),
  )
  if (thread !== null) {
    const messages = yield* Effect.promise(() =>
      ctx.db
        .query('messages')
        .withIndex('by_thread', (q) => q.eq('threadId', thread._id))
        .take(DELETE_BATCH),
    )
    yield* Effect.forEach(messages, (m) => Effect.promise(() => ctx.db.delete(m._id)), { discard: true })
    if (messages.length === 0) {
      yield* deleteDrafts(ctx, thread._id)
      yield* Effect.promise(() => ctx.db.delete(thread._id))
    }
    return true
  }

  if (yield* deleteOverview(ctx, stale._id)) return true

  const files = yield* Effect.promise(() =>
    ctx.db
      .query('ingestFiles')
      .withIndex('by_job', (q) => q.eq('jobId', stale._id))
      .take(DELETE_BATCH),
  )
  yield* Effect.forEach(
    files,
    (file) =>
      Effect.gen(function* () {
        const upload = yield* Effect.promise(() => ctx.db.system.get(file.upload))
        if (upload !== null) yield* Effect.promise(() => ctx.storage.delete(file.upload))
        yield* Effect.promise(() => ctx.db.delete(file._id))
      }),
    { discard: true },
  )
  if (files.length === 0) yield* Effect.promise(() => ctx.db.delete(stale._id))
  return true
})
