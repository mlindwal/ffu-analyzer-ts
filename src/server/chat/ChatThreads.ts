import { Context, Effect, Layer, Schema } from 'effect'
import type { AnswerDraft, ChatTurn } from '#domain/Chat'
import type { Citation } from '#domain/Citations'
import { NoDocuments, ThreadNotFound } from '#domain/Errors'
import { internal } from '../../../convex/_generated/api.js'
import type { Id } from '../../../convex/_generated/dataModel.js'
import { ActionCtx } from '../convex/ConvexCtx.ts'

export type ThreadId = Id<'threads'>
export type MessageId = Id<'messages'>

class DraftNotSaved extends Schema.TaggedError<DraftNotSaved>()('DraftNotSaved', {
  cause: Schema.Defect(),
}) {}

export interface StoredMessage {
  readonly id: MessageId
  readonly threadId: ThreadId
  readonly role: ChatTurn['role']
  readonly content: string
  readonly citations: ReadonlyArray<Citation>
}

export class ChatThreads extends Context.Service<
  ChatThreads,
  {
    addQuestion(input: {
      readonly threadId: string | null
      readonly content: string
    }): Effect.Effect<{ readonly threadId: ThreadId; readonly messageId: MessageId }, NoDocuments | ThreadNotFound>
    historyBefore(threadId: ThreadId, messageId: MessageId): Effect.Effect<ReadonlyArray<ChatTurn>>
    addAnswer(
      threadId: ThreadId,
      answer: { readonly text: string; readonly citations: ReadonlyArray<Citation> },
    ): Effect.Effect<void>
    saveDraft(threadId: ThreadId, draft: AnswerDraft): Effect.Effect<void>
    deleteMessage(messageId: MessageId): Effect.Effect<void>
  }
>()('ffu-analyzer-ts/server/chat/ChatThreads') {
  static readonly layer: Layer.Layer<ChatThreads, never, ActionCtx> = Layer.effect(
    ChatThreads,
    Effect.gen(function* () {
      const ctx = yield* ActionCtx
      return ChatThreads.of({
        addQuestion: Effect.fn('ChatThreads.addQuestion')(function* (input) {
          const result = yield* Effect.promise(
            (): Promise<
              | { readonly ok: true; readonly threadId: ThreadId; readonly messageId: MessageId }
              | { readonly ok: false; readonly reason: 'NoDocuments' | 'ThreadNotFound' }
            > => ctx.runMutation(internal.threads.addQuestion, { ...input }),
          )
          if (result.ok) return { threadId: result.threadId, messageId: result.messageId }
          return yield* result.reason === 'NoDocuments'
            ? new NoDocuments()
            : new ThreadNotFound({ threadId: input.threadId ?? '' })
        }),
        historyBefore: (threadId, messageId) =>
          Effect.promise(
            (): Promise<ReadonlyArray<ChatTurn>> =>
              ctx.runQuery(internal.threads.historyBefore, { threadId, messageId }),
          ),
        addAnswer: (threadId, answer) =>
          Effect.promise(
            (): Promise<null> =>
              ctx.runMutation(internal.threads.addMessage, {
                threadId,
                role: 'assistant',
                content: answer.text,
                citations: [...answer.citations],
              }),
          ).pipe(Effect.asVoid),
        saveDraft: (threadId, draft) =>
          Effect.tryPromise({
            try: (): Promise<null> =>
              ctx.runMutation(internal.threads.saveDraft, { threadId, ...draft, citations: [...draft.citations] }),
            catch: (cause) => new DraftNotSaved({ cause }),
          }).pipe(Effect.catch((error) => Effect.logWarning('Draft not saved', error.cause))),
        deleteMessage: (messageId) =>
          Effect.promise((): Promise<null> => ctx.runMutation(internal.threads.deleteMessage, { messageId })).pipe(
            Effect.asVoid,
          ),
      })
    }),
  )

  static readonly layerMemory = (options: {
    readonly hasDocuments: boolean
  }): Layer.Layer<ChatThreads | ChatThreadsMemory> =>
    Layer.effect(
      ChatThreads,
      Effect.gen(function* () {
        const memory = yield* ChatThreadsMemory
        let ids = 0
        const nextId = <A>(prefix: string) => {
          ids += 1
          return `${prefix}-${ids}` as A
        }
        return ChatThreads.of({
          addQuestion: ({ threadId, content }) =>
            Effect.gen(function* () {
              if (!options.hasDocuments) return yield* new NoDocuments()
              if (threadId !== null && !memory.messages.some((m) => m.threadId === threadId)) {
                return yield* new ThreadNotFound({ threadId })
              }
              const thread = threadId === null ? nextId<ThreadId>('thread') : (threadId as ThreadId)
              const messageId = nextId<MessageId>('message')
              memory.messages.push({ id: messageId, threadId: thread, role: 'user', content, citations: [] })
              return { threadId: thread, messageId }
            }),
          historyBefore: (threadId, messageId) =>
            Effect.sync(() => {
              const thread = memory.messages.filter((m) => m.threadId === threadId)
              const end = thread.findIndex((m) => m.id === messageId)
              return thread.slice(0, end).map(({ role, content }) => ({ role, content }))
            }),
          addAnswer: (threadId, { text, citations }) =>
            Effect.sync(() => {
              memory.messages.push({ id: nextId('message'), threadId, role: 'assistant', content: text, citations })
              memory.drafts.delete(threadId)
            }),
          saveDraft: (threadId, draft) =>
            Effect.sync(() => {
              memory.drafts.set(threadId, draft)
              memory.savedDrafts.push(draft)
            }),
          deleteMessage: (messageId) =>
            Effect.sync(() => {
              const index = memory.messages.findIndex((m) => m.id === messageId)
              const message = memory.messages[index]
              if (message === undefined) return
              memory.messages.splice(index, 1)
              memory.drafts.delete(message.threadId)
            }),
        })
      }),
    ).pipe(
      Layer.provideMerge(Layer.sync(ChatThreadsMemory, () => ({ messages: [], drafts: new Map(), savedDrafts: [] }))),
    )
}

export class ChatThreadsMemory extends Context.Service<
  ChatThreadsMemory,
  {
    readonly messages: Array<StoredMessage>
    readonly drafts: Map<ThreadId, AnswerDraft>
    readonly savedDrafts: Array<AnswerDraft>
  }
>()('ffu-analyzer-ts/server/chat/ChatThreads/ChatThreadsMemory') {}
