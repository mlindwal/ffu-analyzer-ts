import { Effect, Schema } from 'effect'
import { Query } from 'effect/ui'
import { ChatMessage } from '#domain/Chat'
import { AppError } from '#domain/Errors'
import { api } from '../../../convex/_generated/api.js'
import { Convex } from '../backend/Convex.ts'

/** The messages of one conversation, pushed by Convex; null once the thread is gone (documents replaced). */
export class LiveThreadMessages extends Query.StreamService<LiveThreadMessages>()(
  'ffu-analyzer-ts/web/queries/LiveThreadMessages',
  {
    args: { threadId: Schema.String },
    success: Schema.NullOr(Schema.Array(ChatMessage)),
    error: AppError,
  },
) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const convex = yield* Convex
      return ({ threadId }) => convex.watch(api.threads.messages, { threadId })
    }),
  )
}
