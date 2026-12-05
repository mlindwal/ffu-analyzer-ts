'use node'
import { v } from 'convex/values'
import { Layer } from 'effect'
import { OpenAiLanguageModelLive } from '#server/ai/OpenAi'
import { ChatAgent } from '#server/chat/ChatAgent'
import { runAction } from '#server/convex/run'
import { DocumentStore } from '#server/documents/DocumentStore'
import { action } from './_generated/server.js'

const ChatAgentLive = ChatAgent.layer.pipe(Layer.provide([DocumentStore.layer, OpenAiLanguageModelLive]))

/** Answer a question about the processed FFU, given the conversation so far. */
export const ask = action({
  args: {
    message: v.string(),
    history: v.array(v.object({ role: v.union(v.literal('user'), v.literal('assistant')), content: v.string() })),
  },
  handler: (ctx, input): Promise<string> =>
    runAction(
      ctx,
      ChatAgent.use((agent) => agent.answer(input)),
      ChatAgentLive,
    ),
})
