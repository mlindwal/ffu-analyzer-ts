import { Effect, Schema } from 'effect'
import { Query } from 'effect/ui'
import { ThreadView } from '#domain/Chat'
import { AppError } from '#domain/Errors'
import { api } from '../../../convex/_generated/api.js'
import { Convex } from '../backend/Convex.ts'

export class LiveThread extends Query.StreamService<LiveThread>()('ffu-analyzer-ts/web/queries/LiveThread', {
  args: { threadId: Schema.String },
  success: Schema.NullOr(ThreadView),
  error: AppError,
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const convex = yield* Convex
      return ({ threadId }) => convex.watch(api.threads.get, { threadId })
    }),
  )
}
