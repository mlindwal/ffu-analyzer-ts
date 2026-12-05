import { OpenAiClient, OpenAiEmbeddingModel, OpenAiLanguageModel } from '@effect/ai-openai'
import { Config, Effect, Layer } from 'effect'
import type { EmbeddingModel, LanguageModel } from 'effect/ai'
import { FetchHttpClient } from 'effect/http'
import { EMBEDDING_DIMENSIONS } from '../../../convex/schema.ts'

/** Reads OPENAI_API_KEY from the Convex deployment env. */
const OpenAiClientLive = OpenAiClient.layerConfig({ apiKey: Config.Redacted('OPENAI_API_KEY') }).pipe(
  Layer.provide(FetchHttpClient.layer),
)

/** Chat model; OPENAI_MODEL overrides the default. */
export const OpenAiLanguageModelLive: Layer.Layer<LanguageModel.LanguageModel, Config.ConfigError> = Layer.unwrap(
  Effect.gen(function* () {
    const model = yield* Config.String('OPENAI_MODEL').pipe(Config.withDefault('gpt-5.4'))
    return OpenAiLanguageModel.layer({ model })
  }),
).pipe(Layer.provide(OpenAiClientLive))

/** Embedding model; its dimensions must match the vector index in convex/schema.ts. */
export const OpenAiEmbeddingModelLive: Layer.Layer<EmbeddingModel.EmbeddingModel, Config.ConfigError> =
  OpenAiEmbeddingModel.model('text-embedding-3-small', { dimensions: EMBEDDING_DIMENSIONS }).pipe(
    Layer.provide(OpenAiClientLive),
  )
