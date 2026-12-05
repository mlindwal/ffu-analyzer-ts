'use node'
import { v } from 'convex/values'
import { Layer } from 'effect'
import { Embeddings } from '#server/ai/Embeddings'
import { OpenAiEmbeddingModelLive, OpenAiLanguageModelLive } from '#server/ai/OpenAi'
import { ChatAgent } from '#server/chat/ChatAgent'
import { ChatThreads } from '#server/chat/ChatThreads'
import { Conversation } from '#server/chat/Conversation'
import { runAction } from '#server/convex/run'
import { DocumentStore } from '#server/documents/DocumentStore'
import { Retriever } from '#server/retrieval/Retriever'
import { action } from './_generated/server.js'

const ConversationLive = Conversation.layer.pipe(
  Layer.provide([
    ChatThreads.layer,
    ChatAgent.layer.pipe(
      Layer.provide([
        DocumentStore.layer,
        OpenAiLanguageModelLive,
        Retriever.layer.pipe(Layer.provide(Embeddings.layer.pipe(Layer.provide(OpenAiEmbeddingModelLive)))),
      ]),
    ),
  ]),
)

/** Ask a question in a thread (null starts one). Returns the thread id; messages arrive via `threads.messages`. */
export const ask = action({
  args: { threadId: v.union(v.string(), v.null()), message: v.string() },
  handler: (ctx, input): Promise<string> =>
    runAction(
      ctx,
      Conversation.use((conversation) => conversation.ask(input)),
      ConversationLive,
    ),
})
