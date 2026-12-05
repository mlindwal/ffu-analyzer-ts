/**
 * Answers questions about the processed FFU with a tool-calling loop.
 *
 * The model sees the document list (real Convex ids) and may read any
 * document's full text through the `read_document` tool. Phase 3 replaces
 * whole-document reads with retrieval and citations.
 */

import { Context, Effect, Layer, Schema } from 'effect'
import { Chat, LanguageModel, Tool, Toolkit } from 'effect/ai'
import type { ChatTurn } from '#domain/Chat'
import type { DocumentSummary } from '#domain/Document'
import { DocumentNotFound, LanguageModelError, ToolStepLimitExceeded } from '#domain/Errors'
import { DocumentStore } from '../documents/DocumentStore.ts'

export const MAX_TOOL_STEPS = 10

const ReadDocument = Tool.make('read_document', {
  description: 'Read the full extracted text of one FFU document.',
  parameters: Schema.Struct({
    document_id: Schema.String.annotate({ description: 'A document id from the list in the system prompt.' }),
  }),
  success: Schema.String,
  failure: DocumentNotFound,
  // The model sees "not found" as the tool result and can recover, instead of the whole answer failing.
  failureMode: 'return',
})

export const FfuToolkit = Toolkit.make(ReadDocument)

const FfuToolkitLayer = FfuToolkit.toLayer(
  Effect.gen(function* () {
    const store = yield* DocumentStore
    return FfuToolkit.of({
      read_document: ({ document_id }) => store.readText(document_id),
    })
  }),
)

export const systemPrompt = (documents: ReadonlyArray<DocumentSummary>): string =>
  [
    'You are an FFU document analyst for Swedish construction tender documents (förfrågningsunderlag).',
    'Available documents (id: filename):',
    ...documents.map((doc) => `${doc.id}: ${doc.filename}`),
    'Use read_document when you need the full content of a document.',
  ].join('\n')

export class ChatAgent extends Context.Service<
  ChatAgent,
  {
    answer(input: {
      readonly message: string
      readonly history: ReadonlyArray<ChatTurn>
    }): Effect.Effect<string, LanguageModelError | ToolStepLimitExceeded>
  }
>()('ffu-analyzer-ts/server/chat/ChatAgent') {
  static readonly layer: Layer.Layer<ChatAgent, never, DocumentStore | LanguageModel.LanguageModel> = Layer.effect(
    ChatAgent,
    Effect.gen(function* () {
      const store = yield* DocumentStore
      const model = yield* LanguageModel.LanguageModel
      const toolkit = yield* FfuToolkit

      return ChatAgent.of({
        answer: Effect.fn('ChatAgent.answer')(
          function* ({ message, history }) {
            const documents = yield* store.list
            const session = yield* Chat.fromPrompt([
              { role: 'system', content: systemPrompt(documents) },
              ...history,
              { role: 'user', content: message },
            ])
            for (let step = 1; step <= MAX_TOOL_STEPS; step++) {
              const response = yield* session.generateText({ prompt: [], toolkit })
              yield* Effect.annotateCurrentSpan({ steps: step })
              if (response.toolCalls.length === 0) return response.text
            }
            return yield* new ToolStepLimitExceeded({ steps: MAX_TOOL_STEPS })
          },
          Effect.provideService(LanguageModel.LanguageModel, model),
          Effect.catchTag('AiError', (error) => Effect.fail(new LanguageModelError({ message: error.message }))),
        ),
      })
    }),
  ).pipe(Layer.provide(FfuToolkitLayer))
}
