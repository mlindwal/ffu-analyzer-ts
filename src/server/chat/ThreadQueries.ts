/**
 * Conversations on the database side (see `convex/threads.ts`). A thread belongs to
 * the ingest job that was current when it started; once that job is replaced the
 * thread is gone for the user (its citations would point at deleted documents)
 * and `IngestQueries.cleanupStale` deletes it.
 */
import { Effect } from 'effect'
import type { ChatMessage, ChatRole, ChatTurn } from '#domain/Chat'
import type { Citation } from '#domain/Citations'
import type { Id } from '../../../convex/_generated/dataModel.js'
import type { QueryCtx as ConvexQueryCtx } from '../../../convex/_generated/server.js'
import { MutationCtx, QueryCtx } from '../convex/ConvexCtx.ts'
import { currentJob } from '../documents/DocumentQueries.ts'

/** The thread, if `threadId` names one of the current job. */
const findCurrentThread = (ctx: ConvexQueryCtx, threadId: string) =>
  Effect.gen(function* () {
    const id = ctx.db.normalizeId('threads', threadId)
    const [thread, job] = yield* Effect.all([
      id === null ? Effect.succeed(null) : Effect.promise(() => ctx.db.get(id)),
      currentJob(ctx),
    ])
    return thread !== null && job !== null && thread.jobId === job._id ? thread : null
  })

const threadMessages = (ctx: ConvexQueryCtx, threadId: Id<'threads'>) =>
  Effect.promise(() =>
    ctx.db
      .query('messages')
      .withIndex('by_thread', (q) => q.eq('threadId', threadId))
      .collect(),
  )

export const listMessages = Effect.fn('ThreadQueries.listMessages')(function* (threadId: string) {
  const ctx = yield* QueryCtx
  const thread = yield* findCurrentThread(ctx, threadId)
  if (thread === null) return null
  const messages = yield* threadMessages(ctx, thread._id)
  return messages.map((m): ChatMessage => ({ id: m._id, role: m.role, content: m.content, citations: m.citations }))
})

/** The conversation before `messageId`, as model history. */
export const historyBefore = Effect.fn('ThreadQueries.historyBefore')(function* (
  threadId: Id<'threads'>,
  messageId: Id<'messages'>,
) {
  const ctx = yield* QueryCtx
  const messages = yield* threadMessages(ctx, threadId)
  const end = messages.findIndex((m) => m._id === messageId)
  return messages
    .slice(0, end === -1 ? messages.length : end)
    .map((m): ChatTurn => ({ role: m.role, content: m.content }))
})

/**
 * Stores the user's question, starting a thread for the current job when `threadId` is null.
 * Called from an action, so refusals are returned as data: a failing mutation would reach
 * the action as an untyped exception.
 */
export const addQuestion = Effect.fn('ThreadQueries.addQuestion')(function* (input: {
  readonly threadId: string | null
  readonly content: string
}) {
  const ctx = yield* MutationCtx
  let threadId: Id<'threads'>
  if (input.threadId === null) {
    const job = yield* currentJob(ctx)
    if (job === null) return { ok: false, reason: 'NoDocuments' } as const
    threadId = yield* Effect.promise(() => ctx.db.insert('threads', { jobId: job._id }))
  } else {
    const thread = yield* findCurrentThread(ctx, input.threadId)
    if (thread === null) return { ok: false, reason: 'ThreadNotFound' } as const
    threadId = thread._id
  }
  const messageId = yield* Effect.promise(() =>
    ctx.db.insert('messages', { threadId, role: 'user', content: input.content, citations: [] }),
  )
  return { ok: true, threadId, messageId } as const
})

export const addMessage = Effect.fn('ThreadQueries.addMessage')(function* (input: {
  readonly threadId: Id<'threads'>
  readonly role: ChatRole
  readonly content: string
  readonly citations: ReadonlyArray<Citation>
}) {
  const ctx = yield* MutationCtx
  const thread = yield* Effect.promise(() => ctx.db.get(input.threadId))
  if (thread === null) return
  yield* Effect.promise(() => ctx.db.insert('messages', { ...input, citations: [...input.citations] }))
})

export const deleteMessage = Effect.fn('ThreadQueries.deleteMessage')(function* (messageId: Id<'messages'>) {
  const ctx = yield* MutationCtx
  const message = yield* Effect.promise(() => ctx.db.get(messageId))
  if (message !== null) yield* Effect.promise(() => ctx.db.delete(messageId))
})
