import { assert, describe, it } from '@effect/vitest'
import { Effect, Fiber, Layer } from 'effect'
import { AiError, EmbeddingModel } from 'effect/ai'
import { TestClock } from 'effect/testing'
import { EmbeddingError } from '#domain/Errors'
import { EMBEDDING_BATCH, Embeddings, hashEmbed } from './Embeddings.ts'

/** A fake provider that fails with `errors` first, then embeds each input as [length]; records batch sizes. */
const fakeModel = (errors: ReadonlyArray<AiError.AiErrorReason>) => {
  const calls: Array<number> = []
  const layer = Layer.effect(
    EmbeddingModel.EmbeddingModel,
    EmbeddingModel.make({
      embedMany: ({ inputs }) =>
        Effect.suspend(() => {
          calls.push(inputs.length)
          const reason = errors[calls.length - 1]
          return reason === undefined
            ? Effect.succeed({ results: inputs.map((text) => [text.length]), usage: { inputTokens: undefined } })
            : Effect.fail(AiError.make({ module: 'Fake', method: 'embedMany', reason }))
        }),
    }),
  )
  return { calls, layer: Embeddings.layer.pipe(Layer.provide(layer)) }
}

const embedAll = (texts: ReadonlyArray<string>) => Embeddings.use((e) => e.embedAll(texts))

describe('Embeddings', () => {
  it.effect('batches inputs and keeps their order', () => {
    const fake = fakeModel([])
    const texts = Array.from({ length: EMBEDDING_BATCH * 2 + 3 }, (_, i) => 'x'.repeat(i + 1))
    return Effect.gen(function* () {
      const vectors = yield* embedAll(texts)
      assert.deepStrictEqual(
        vectors.map((v) => v[0]),
        texts.map((t) => t.length),
      )
      assert.deepStrictEqual(fake.calls, [EMBEDDING_BATCH, EMBEDDING_BATCH, 3])
    }).pipe(Effect.provide(fake.layer))
  })

  it.effect('retries rate limits with backoff', () => {
    const fake = fakeModel([new AiError.RateLimitError({}), new AiError.RateLimitError({})])
    return Effect.gen(function* () {
      const fiber = yield* Effect.forkChild(embedAll(['Mängdförteckning']))
      yield* TestClock.adjust('1 minute')
      const vectors = yield* Fiber.join(fiber)
      assert.deepStrictEqual(vectors, [[16]])
      assert.lengthOf(fake.calls, 3)
    }).pipe(Effect.provide(fake.layer))
  })

  it.effect('fails fast with EmbeddingError on a non-retryable error', () => {
    const fake = fakeModel([new AiError.AuthenticationError({ kind: 'InvalidKey' })])
    return Effect.gen(function* () {
      const error = yield* Effect.flip(embedAll(['a']))
      assert.instanceOf(error, EmbeddingError)
      assert.lengthOf(fake.calls, 1)
    }).pipe(Effect.provide(fake.layer))
  })
})

describe('hashEmbed', () => {
  const cosine = (a: ReadonlyArray<number>, b: ReadonlyArray<number>) =>
    a.reduce((sum, x, i) => sum + x * (b[i] ?? 0), 0)

  it('scores texts that share words higher', () => {
    const query = hashEmbed('sysselsättningskrav lärlingar', 64)
    const related = hashEmbed('Krav på sysselsättningskrav för lärlingar i entreprenaden', 64)
    const unrelated = hashEmbed('Geoteknisk undersökning av lera och silt', 64)
    assert.isAbove(cosine(query, related), cosine(query, unrelated))
  })
})
