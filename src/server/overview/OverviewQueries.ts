import { Effect, Option, Schema } from 'effect'
import { OverviewSection } from '#domain/DocumentRoles'
import { NoDocuments } from '#domain/Errors'
import { type OverviewView, ProjectFacts, TimelineFacts } from '#domain/Overview'
import { QuantityFacts } from '#domain/Quantities'
import { internal } from '../../../convex/_generated/api.js'
import type { Doc, Id } from '../../../convex/_generated/dataModel.js'
import type { MutationCtx as ConvexMutationCtx, QueryCtx as ConvexQueryCtx } from '../../../convex/_generated/server.js'
import { MutationCtx, QueryCtx } from '../convex/ConvexCtx.ts'
import { currentJob } from '../documents/DocumentQueries.ts'

type JobId = Id<'ingestJobs'>
type Row = Doc<'overviewSections'>

export const SECTIONS: ReadonlyArray<OverviewSection> = OverviewSection.literals

const sectionRows = (ctx: ConvexQueryCtx, jobId: JobId) =>
  Effect.promise(() =>
    ctx.db
      .query('overviewSections')
      .withIndex('by_job', (q) => q.eq('jobId', jobId))
      .collect(),
  )

const findRow = (ctx: ConvexQueryCtx, jobId: JobId, section: OverviewSection) =>
  Effect.promise(() =>
    ctx.db
      .query('overviewSections')
      .withIndex('by_job', (q) => q.eq('jobId', jobId).eq('section', section))
      .first(),
  )

const isCurrent = (ctx: ConvexQueryCtx, jobId: JobId) => currentJob(ctx).pipe(Effect.map((job) => job?._id === jobId))

export const requestSections = (
  ctx: ConvexMutationCtx,
  jobId: JobId,
  sections: ReadonlyArray<OverviewSection>,
): Effect.Effect<void> =>
  Effect.forEach(
    sections,
    (section) =>
      Effect.gen(function* () {
        const row = yield* findRow(ctx, jobId, section)
        const run = (row?.run ?? 0) + 1
        if (row === null) {
          const fresh = { jobId, section, status: 'queued' as const, run, content: null, dropped: 0, error: null }
          yield* Effect.promise(() => ctx.db.insert('overviewSections', fresh))
        } else {
          yield* Effect.promise(() => ctx.db.patch(row._id, { status: 'queued', run, error: null }))
        }
        yield* Effect.promise(() =>
          ctx.scheduler.runAfter(0, internal.overviewActions.generateSection, { jobId, section, run }),
        )
      }),
    { discard: true },
  )

export const generateOverview = Effect.fn('OverviewQueries.generateOverview')(function* (
  sections: ReadonlyArray<OverviewSection>,
): Effect.fn.Return<void, NoDocuments, MutationCtx> {
  const ctx = yield* MutationCtx
  const job = yield* currentJob(ctx)
  if (job === null) return yield* new NoDocuments()
  yield* requestSections(ctx, job._id, sections.length === 0 ? SECTIONS : sections)
})

export const startWhenIngested = (ctx: ConvexMutationCtx, jobId: JobId): Effect.Effect<void> =>
  Effect.gen(function* () {
    if (!(yield* isCurrent(ctx, jobId))) return
    const files = yield* Effect.promise(() =>
      ctx.db
        .query('ingestFiles')
        .withIndex('by_job', (q) => q.eq('jobId', jobId))
        .collect(),
    )
    const finished = files.every((file) => file.status === 'done' || file.status === 'failed')
    if (!finished || !files.some((file) => file.status === 'done')) return
    if ((yield* sectionRows(ctx, jobId)).length > 0) return
    yield* requestSections(ctx, jobId, SECTIONS)
  })

export const beginSection = Effect.fn('OverviewQueries.beginSection')(function* (input: {
  readonly jobId: JobId
  readonly section: OverviewSection
  readonly run: number
}) {
  const ctx = yield* MutationCtx
  const row = yield* findRow(ctx, input.jobId, input.section)
  if (row === null || row.run !== input.run || row.status !== 'queued') return false
  if (!(yield* isCurrent(ctx, input.jobId))) return false
  yield* Effect.promise(() => ctx.db.patch(row._id, { status: 'running' }))
  return true
})

export const finishSection = Effect.fn('OverviewQueries.finishSection')(function* (input: {
  readonly jobId: JobId
  readonly section: OverviewSection
  readonly run: number
  readonly status: 'done' | 'failed'
  readonly content: string | null
  readonly dropped: number
  readonly error: string | null
}) {
  const ctx = yield* MutationCtx
  const row = yield* findRow(ctx, input.jobId, input.section)
  if (row === null || row.run !== input.run) return
  const { status, dropped, error } = input
  yield* Effect.promise(() =>
    ctx.db.patch(row._id, status === 'done' ? { status, dropped, error, content: input.content } : { status, error }),
  )
})

const decodeProject = Schema.decodeUnknownOption(Schema.fromJsonString(ProjectFacts))
const decodeTimeline = Schema.decodeUnknownOption(Schema.fromJsonString(TimelineFacts))
const decodeQuantities = Schema.decodeUnknownOption(Schema.fromJsonString(QuantityFacts))

const stateOf = <A>(row: Row | undefined, decode: (content: string) => Option.Option<A>) =>
  row === undefined
    ? { status: 'missing' as const, error: null, dropped: 0, facts: null }
    : {
        status: row.status,
        error: row.error,
        dropped: row.dropped,
        facts: row.content === null ? null : Option.getOrNull(decode(row.content)),
      }

export const getOverview: Effect.Effect<OverviewView | null, never, QueryCtx> = Effect.gen(function* () {
  const ctx = yield* QueryCtx
  const job = yield* currentJob(ctx)
  if (job === null) return null
  const rows = yield* sectionRows(ctx, job._id)
  const row = (section: OverviewSection) => rows.find((r) => r.section === section)
  return {
    jobId: job._id,
    project: stateOf(row('project'), decodeProject),
    timeline: stateOf(row('timeline'), decodeTimeline),
    quantities: stateOf(row('quantities'), decodeQuantities),
  }
})

export const deleteOverview = (ctx: ConvexMutationCtx, jobId: JobId) =>
  Effect.gen(function* () {
    const rows = yield* sectionRows(ctx, jobId)
    yield* Effect.forEach(rows, (row) => Effect.promise(() => ctx.db.delete(row._id)), { discard: true })
    return rows.length > 0
  })
