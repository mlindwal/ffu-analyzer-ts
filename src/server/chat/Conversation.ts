/**
 * One question in a persisted conversation: store it, answer it with the thread's
 * history (read on the server, never trusted from the client), store the answer.
 */
import { Context, Effect, Layer } from 'effect'
import type { LanguageModelError, NoDocuments, ThreadNotFound, ToolStepLimitExceeded } from '#domain/Errors'
import { ChatAgent } from './ChatAgent.ts'
import { ChatThreads, type ThreadId } from './ChatThreads.ts'

export class Conversation extends Context.Service<
  Conversation,
  {
    /** Returns the thread id (new when `threadId` is null). On failure the question is removed again. */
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
            const answer = yield* agent.answer({ message, history })
            yield* threads.addAnswer(question.threadId, answer)
          }).pipe(Effect.onError(() => threads.deleteMessage(question.messageId)))
          return question.threadId
        }),
      })
    }),
  )
}
