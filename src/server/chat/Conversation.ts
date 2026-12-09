import { Clock, Context, Effect, Layer, Ref } from 'effect'
import type { AnswerDraft } from '#domain/Chat'
import type { LanguageModelError, NoDocuments, ThreadNotFound, ToolStepLimitExceeded } from '#domain/Errors'
import { ChatAgent, type ReportProgress } from './ChatAgent.ts'
import { ChatThreads, type ThreadId } from './ChatThreads.ts'

export const DRAFT_INTERVAL_MS = 250

const throttledDrafts = (save: (draft: AnswerDraft) => Effect.Effect<void>) =>
  Effect.gen(function* () {
    const last = yield* Ref.make<{ readonly at: number; readonly activity: string | null } | null>(null)
    const report: ReportProgress = (draft) =>
      Effect.gen(function* () {
        const now = yield* Clock.currentTimeMillis
        const previous = yield* Ref.get(last)
        const due = previous === null || previous.activity !== draft.activity || now - previous.at >= DRAFT_INTERVAL_MS
        if (!due) return
        yield* Ref.set(last, { at: now, activity: draft.activity })
        yield* save(draft)
      })
    return report
  })

export class Conversation extends Context.Service<
  Conversation,
  {
    ask(input: {
      readonly threadId: string | null
      readonly message: string
    }): Effect.Effect<ThreadId, NoDocuments | ThreadNotFound | LanguageModelError | ToolStepLimitExceeded>
  }
>()('ffu-analyzer-ts/server/chat/Conversation') {
  static readonly layer: Layer.Layer<Conversation, never, ChatThreads | ChatAgent> = Layer.effect(
    Conversation,
    Effect.gen(function* () {
      const threads = yield* ChatThreads
      const agent = yield* ChatAgent
      return Conversation.of({
        ask: Effect.fn('Conversation.ask')(function* ({ threadId, message }) {
          const question = yield* threads.addQuestion({ threadId, content: message })
          yield* Effect.gen(function* () {
            const history = yield* threads.historyBefore(question.threadId, question.messageId)
            const onProgress = yield* throttledDrafts((draft) => threads.saveDraft(question.threadId, draft))
            const answer = yield* agent.answer({ message, history, onProgress })
            yield* threads.addAnswer(question.threadId, answer)
          }).pipe(Effect.onError(() => threads.deleteMessage(question.messageId)))
          return question.threadId
        }),
      })
    }),
  )
}
