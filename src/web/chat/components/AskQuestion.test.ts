import { assert, layer } from '@effect/vitest'
import { Effect, Layer } from 'effect'
import { LanguageModelError, ThreadNotFound } from '#domain/Errors'
import { Convex } from '../../backend/Convex.ts'
import { AskQuestion, ChatPanelMessage } from './ChatPanel.ts'

const fakeBackend = Convex.layerTest({
  'chat:ask': ({ threadId, message }: { readonly threadId: string | null; readonly message: string }) =>
    message === 'boom'
      ? Effect.fail(new LanguageModelError({ message: 'rate limited' }))
      : threadId === 'gone'
        ? Effect.fail(new ThreadNotFound({ threadId }))
        : Effect.succeed(threadId ?? 'thread-1'),
})

layer(AskQuestion.layer.pipe(Layer.provide(fakeBackend)))('AskQuestion', (it) => {
  it.effect('reports the thread the question went to', () =>
    Effect.gen(function* () {
      assert.deepStrictEqual(
        yield* AskQuestion.make({ threadId: null, message: 'Hej' }).effect,
        ChatPanelMessage.SucceededAsk({ threadId: 'thread-1' }),
      )
    }),
  )

  it.effect('turns a typed server error into a readable FailedAsk', () =>
    Effect.gen(function* () {
      assert.deepStrictEqual(
        yield* AskQuestion.make({ threadId: 'thread-1', message: 'boom' }).effect,
        ChatPanelMessage.FailedAsk({
          question: 'boom',
          reason: 'The language model request failed: rate limited',
          threadGone: false,
        }),
      )
    }),
  )

  it.effect('flags a thread whose documents were replaced', () =>
    Effect.gen(function* () {
      const message = yield* AskQuestion.make({ threadId: 'gone', message: 'Hej' }).effect
      assert.isTrue(message._tag === 'FailedAsk' && message.threadGone)
    }),
  )
})
