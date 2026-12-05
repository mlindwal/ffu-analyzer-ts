import { assert, describe, it } from '@effect/vitest'
import { Effect, Option, Stream } from 'effect'
import { KeyValueStore } from 'effect/persistence'
import { HistoryChange } from '#domain/SavedConversations'
import { ConversationHistory, STORAGE_KEY } from './ConversationHistory.ts'

const latest = ConversationHistory.use((history) => history.changes.pipe(Stream.take(1), Stream.runHead)).pipe(
  Effect.map(Option.getOrNull),
)

describe('ConversationHistory', () => {
  it.effect('saves each change to storage and reads it back on the next start', () =>
    Effect.gen(function* () {
      const store = yield* KeyValueStore.KeyValueStore
      yield* ConversationHistory.use((history) =>
        history.record(HistoryChange.cases.Started.make({ jobId: 'job-1', threadId: 'thread-1', title: 'Hej' })),
      ).pipe(Effect.provide(ConversationHistory.layer))
      assert.include(yield* store.get(STORAGE_KEY), 'thread-1')

      const reloaded = yield* latest.pipe(Effect.provide(ConversationHistory.layer))
      assert.strictEqual(reloaded?.active, 'thread-1')
      assert.deepStrictEqual(
        reloaded?.conversations.map((c) => c.title),
        ['Hej'],
      )
    }).pipe(Effect.provide(KeyValueStore.layerMemory)),
  )

  it.effect('starts empty when the stored data is unreadable', () =>
    Effect.gen(function* () {
      const store = yield* KeyValueStore.KeyValueStore
      yield* store.set(STORAGE_KEY, '{not json')
      assert.isNull(yield* latest.pipe(Effect.provide(ConversationHistory.layer)))
    }).pipe(Effect.provide(KeyValueStore.layerMemory)),
  )
})
