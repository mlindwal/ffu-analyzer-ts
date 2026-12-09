import { Effect } from 'effect'
import type { AnswerDraft, ChatMessage, ChatRole, ChatTurn, ThreadView } from '#domain/Chat'
import type { Citation } from '#domain/Citations'
import { NoDocuments } from '#domain/Errors'
import type { Id } from '../../../convex/_generated/dataModel.js'
import type { MutationCtx as ConvexMutationCtx, QueryCtx as ConvexQueryCtx } from '../../../convex/_generated/server.js'
import { MutationCtx, QueryCtx } from '../convex/ConvexCtx.ts'
import { currentJob } from '../documents/DocumentQueries.ts'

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

const threadDraft = (ctx: ConvexQueryCtx, threadId: Id<'threads'>) =>
  Effect.promise(() =>
    ctx.db
      .query('drafts')
      .withIndex('by_thread', (q) => q.eq('threadId', threadId))
      .first(),
  )

export const deleteDrafts = (ctx: ConvexMutationCtx, threadId: Id<'threads'>) =>
  Effect.gen(function* () {
    const drafts = yield* Effect.promise(() =>
      ctx.db
        .query('drafts')
        .withIndex('by_thread', (q) => q.eq('threadId', threadId))
        .collect(),
    )
    yield* Effect.forEach(drafts, (draft) => Effect.promise(() => ctx.db.delete(draft._id)), { discard: true })
  })

export const getThread = Effect.fn('ThreadQueries.getThread')(function* (threadId: string) {
  const ctx = yield* QueryCtx
  const thread = yield* findCurrentThread(ctx, threadId)
  if (thread === null) return null
  const [messages, draft] = yield* Effect.all([threadMessages(ctx, thread._id), threadDraft(ctx, thread._id)])
  return {
    messages: messages.map(
      (m): ChatMessage => ({ id: m._id, role: m.role, content: m.content, citations: m.citations }),
    ),
    draft: draft === null ? null : { text: draft.text, activity: draft.activity, citations: draft.citations },
  } satisfies ThreadView
})

export const saveDraft = Effect.fn('ThreadQueries.saveDraft')(function* (threadId: Id<'threads'>, draft: AnswerDraft) {
  const ctx = yield* MutationCtx
  const fields = { text: draft.text, activity: draft.activity, citations: [...draft.citations] }
  const existing = yield* threadDraft(ctx, threadId)
  if (existing !== null) return yield* Effect.promise(() => ctx.db.patch(existing._id, fields))
  const thread = yield* Effect.promise(() => ctx.db.get(threadId))
  if (thread !== null) yield* Effect.promise(() => ctx.db.insert('drafts', { threadId, ...fields }))
})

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

const insertThread = (ctx: ConvexMutationCtx) =>
  Effect.gen(function* () {
    const job = yield* currentJob(ctx)
    if (job === null) return null
    return yield* Effect.promise(() => ctx.db.insert('threads', { jobId: job._id }))
  })

export const startThread: Effect.Effect<Id<'threads'>, NoDocuments, MutationCtx> = Effect.gen(function* () {
  const threadId = yield* insertThread(yield* MutationCtx)
  if (threadId === null) return yield* new NoDocuments()
  return threadId
})

export const addQuestion = Effect.fn('ThreadQueries.addQuestion')(function* (input: {
  readonly threadId: string | null
  readonly content: string
}) {
  const ctx = yield* MutationCtx
  let threadId: Id<'threads'>
  if (input.threadId === null) {
    const created = yield* insertThread(ctx)
    if (created === null) return { ok: false, reason: 'NoDocuments' } as const
    threadId = created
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
  yield* deleteDrafts(ctx, input.threadId)
})

export const deleteMessage = Effect.fn('ThreadQueries.deleteMessage')(function* (messageId: Id<'messages'>) {
  const ctx = yield* MutationCtx
  const message = yield* Effect.promise(() => ctx.db.get(messageId))
  if (message === null) return
  yield* Effect.promise(() => ctx.db.delete(messageId))
  yield* deleteDrafts(ctx, message.threadId)
})
