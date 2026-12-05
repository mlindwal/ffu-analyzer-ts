import { OpenAiClient, OpenAiLanguageModel } from '@effect/ai-openai'
import { Config, Effect, Layer } from 'effect'
import type { LanguageModel } from 'effect/ai'
import { FetchHttpClient } from 'effect/http'

/**
 * The OpenAI-backed `LanguageModel`.
 * Reads OPENAI_API_KEY (required) and OPENAI_MODEL (optional) from the Convex deployment env.
 */
export const OpenAiLanguageModelLive: Layer.Layer<LanguageModel.LanguageModel, Config.ConfigError> = Layer.unwrap(
  Effect.gen(function* () {
    const model = yield* Config.String('OPENAI_MODEL').pipe(Config.withDefault('gpt-5.4'))
    return OpenAiLanguageModel.layer({ model })
  }),
).pipe(
  Layer.provide(OpenAiClient.layerConfig({ apiKey: Config.Redacted('OPENAI_API_KEY') })),
  Layer.provide(FetchHttpClient.layer),
)
