/**
 * This browser's saved conversations (see `#domain/SavedConversations`), kept
 * in `localStorage` through a `KeyValueStore`. One shared value for the whole
 * app: provide the Layer once, in `main.ts`. Storage problems (private mode,
 * a full quota, edited data) only cost the history, never the chat.
 */
import { Clock, Context, Effect, Layer, Option, type Stream, SubscriptionRef } from 'effect'
import { KeyValueStore } from 'effect/persistence'
import { applyHistoryChange, type HistoryChange, SavedConversations } from '#domain/SavedConversations'

export const STORAGE_KEY = 'ffu-analyzer/conversations'

export class ConversationHistory extends Context.Service<
  ConversationHistory,
  {
    /** The saved history now and after every change. */
    readonly changes: Stream.Stream<SavedConversations | null>
    record(change: HistoryChange): Effect.Effect<void>
  }
>()('ffu-analyzer-ts/web/chat/ConversationHistory') {
  /** Backed by the given `KeyValueStore` (`KeyValueStore.layerStorage(() => localStorage)` in the app). */
  static readonly layer: Layer.Layer<ConversationHistory, never, KeyValueStore.KeyValueStore> = Layer.effect(
    ConversationHistory,
    Effect.gen(function* () {
      const store = KeyValueStore.toSchemaStore(yield* KeyValueStore.KeyValueStore, SavedConversations)
      const initial = yield* store.get(STORAGE_KEY).pipe(
        Effect.map(Option.getOrNull),
        Effect.catch((error) =>
          Effect.logWarning('Ignoring unreadable saved conversations', error).pipe(Effect.as(null)),
        ),
      )
      const ref = yield* SubscriptionRef.make<SavedConversations | null>(initial)
      return ConversationHistory.of({
        changes: SubscriptionRef.changes(ref),
        record: Effect.fn('ConversationHistory.record')(function* (change) {
          const now = yield* Clock.currentTimeMillis
          const next = yield* SubscriptionRef.modify(ref, (saved) => {
            const updated = applyHistoryChange(saved, change, now)
            return [updated, updated] as const
          })
          yield* store
            .set(STORAGE_KEY, next)
            .pipe(Effect.catch((error) => Effect.logWarning('Could not save conversations', error)))
        }),
      })
    }),
  )

  /** In memory, for tests and stories. */
  static readonly layerMemory: Layer.Layer<ConversationHistory> = ConversationHistory.layer.pipe(
    Layer.provide(KeyValueStore.layerMemory),
  )
}
