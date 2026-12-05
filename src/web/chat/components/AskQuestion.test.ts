import { assert, layer } from '@effect/vitest'
import { Effect, Layer } from 'effect'
import { LanguageModelError } from '#domain/Errors'
import { Convex } from '../../backend/Convex.ts'
import { AskQuestion, ChatPanelMessage } from './ChatPanel.ts'

const fakeBackend = Convex.layerTest({
  'chat:ask': ({ message }: { readonly message: string }) =>
    message === 'boom'
      ? Effect.fail(new LanguageModelError({ message: 'rate limited' }))
      : Effect.succeed(`Svar på: ${message}`),
})

layer(AskQuestion.layer.pipe(Layer.provide(fakeBackend)))('AskQuestion', (it) => {
  it.effect('turns the answer into SucceededAsk', () =>
    Effect.gen(function* () {
      assert.deepStrictEqual(
        yield* AskQuestion.make({ message: 'Hej', history: [] }).effect,
        ChatPanelMessage.SucceededAsk({ answer: 'Svar på: Hej' }),
      )
    }),
  )

  it.effect('turns a typed server error into a readable FailedAsk', () =>
    Effect.gen(function* () {
      assert.deepStrictEqual(
        yield* AskQuestion.make({ message: 'boom', history: [] }).effect,
        ChatPanelMessage.FailedAsk({
          question: 'boom',
          reason: 'The language model request failed: rate limited',
        }),
      )
    }),
  )
})
