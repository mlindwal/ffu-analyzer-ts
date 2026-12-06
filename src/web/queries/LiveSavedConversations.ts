import { Effect, Schema } from 'effect'
import { Query } from 'effect/ui'
import { SavedConversations } from '#domain/SavedConversations'
import { ConversationHistory } from '../chat/ConversationHistory.ts'

export class LiveSavedConversations extends Query.StreamService<LiveSavedConversations>()(
  'ffu-analyzer-ts/web/queries/LiveSavedConversations',
  {
    args: {},
    success: Schema.NullOr(SavedConversations),
  },
) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const history = yield* ConversationHistory
      return () => history.changes
    }),
  )
}
