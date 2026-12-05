/**
 * Text → vectors for retrieval. Wraps Effect AI's `EmbeddingModel` with the
 * policies ingestion needs: fixed batch size, bounded concurrency, and
 * retries with backoff for rate limits and transient network errors.
 */

import { Context, Effect, Layer, Schedule } from 'effect'
import { EmbeddingModel } from 'effect/ai'
import { EmbeddingError } from '#domain/Errors'

/** Inputs per embedding request. */
export const EMBEDDING_BATCH = 96
const CONCURRENT_REQUESTS = 2

export type Vector = ReadonlyArray<number>

export class Embeddings extends Context.Service<
  Embeddings,
  {
    /** One vector per input, in input order. */
    embedAll(texts: ReadonlyArray<string>): Effect.Effect<ReadonlyArray<Vector>, EmbeddingError>
  }
>()('ffu-analyzer-ts/server/ai/Embeddings') {
  static readonly layer: Layer.Layer<Embeddings, never, EmbeddingModel.EmbeddingModel> = Layer.effect(
    Embeddings,
    Effect.gen(function* () {
      const model = yield* EmbeddingModel.EmbeddingModel
      const embedBatch = (batch: ReadonlyArray<string>) =>
        model.embedMany(batch).pipe(
          // Rate limits and transient network errors: capped, jittered exponential backoff, at most 5 retries.
          Effect.retry(($) =>
            $(Schedule.min([Schedule.exponential('500 millis'), Schedule.spaced('10 seconds')])).pipe(
              Schedule.jittered,
              Schedule.upTo({ times: 5 }),
              Schedule.while(({ input }) => input.isRetryable),
            ),
          ),
          Effect.map((response) => response.embeddings.map((embedding) => embedding.vector)),
          Effect.mapError((error) => new EmbeddingError({ message: error.message })),
        )
      return Embeddings.of({
        embedAll: Effect.fn('Embeddings.embedAll')(function* (texts) {
          const batches = yield* Effect.forEach(chunksOf(texts, EMBEDDING_BATCH), embedBatch, {
            concurrency: CONCURRENT_REQUESTS,
          })
          return batches.flat()
        }),
      })
    }),
  )

  /**
   * Deterministic bag-of-words vectors: texts sharing words get similar vectors.
   * Good enough to test retrieval wiring without a network.
   */
  static readonly layerTest = (dimensions = 64): Layer.Layer<Embeddings> =>
    Layer.succeed(
      Embeddings,
      Embeddings.of({ embedAll: (texts) => Effect.succeed(texts.map((t) => hashEmbed(t, dimensions))) }),
    )
}

const chunksOf = <A>(items: ReadonlyArray<A>, size: number): Array<ReadonlyArray<A>> =>
  Array.from({ length: Math.ceil(items.length / size) }, (_, i) => items.slice(i * size, (i + 1) * size))

export const hashEmbed = (text: string, dimensions: number): Vector => {
  const vector = new Array<number>(dimensions).fill(0)
  for (const word of text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []) {
    let hash = 0
    for (const char of word) hash = (hash * 31 + (char.codePointAt(0) ?? 0)) >>> 0
    vector[hash % dimensions] = (vector[hash % dimensions] ?? 0) + 1
  }
  const norm = Math.hypot(...vector) || 1
  return vector.map((x) => x / norm)
}
