/**
 * Test double for `LanguageModel`: replays a script of turns and records every
 * prompt it was sent. Use it in tests instead of the network.
 *
 *   ScriptedLanguageModel.layer([
 *     { toolCalls: [{ name: 'read_document', params: { document_id: 'doc-1' } }] },
 *     { text: 'The deadline is 2025-06-01.' },
 *   ])
 */
import { Context, Effect, Layer, Stream } from 'effect'
import { AiError, LanguageModel, type Prompt, type Response } from 'effect/ai'

export type ScriptedTurn =
  | { readonly text: string }
  | { readonly toolCalls: ReadonlyArray<{ readonly name: string; readonly params: unknown }> }

const usage = { inputTokens: { total: 0 }, outputTokens: { total: 0 } } as const

const toParts = (turn: ScriptedTurn, index: number): Array<Response.PartEncoded> =>
  'text' in turn
    ? [
        { type: 'text', text: turn.text },
        { type: 'finish', reason: 'stop', usage },
      ]
    : [
        ...turn.toolCalls.map(
          (call, i): Response.PartEncoded => ({
            type: 'tool-call',
            id: `call-${index}-${i}`,
            name: call.name,
            params: call.params,
          }),
        ),
        { type: 'finish', reason: 'tool-calls', usage },
      ]

/** Every prompt the scripted model received, in order. */
export class ScriptedPrompts extends Context.Service<ScriptedPrompts, Array<Prompt.Prompt>>()(
  'ffu-analyzer-ts/server/ai/ScriptedLanguageModel/ScriptedPrompts',
) {}

export const ScriptedLanguageModel = {
  /** Fails with an AiError once the script runs out, so a test notices an unexpected extra turn. */
  layer: (script: ReadonlyArray<ScriptedTurn>): Layer.Layer<LanguageModel.LanguageModel | ScriptedPrompts> =>
    Layer.effect(
      LanguageModel.LanguageModel,
      Effect.gen(function* () {
        const prompts = yield* ScriptedPrompts
        return yield* LanguageModel.make({
          generateText: (options) =>
            Effect.suspend(() => {
              const index = prompts.length
              prompts.push(options.prompt)
              const turn = script[index]
              return turn === undefined
                ? Effect.fail(
                    AiError.make({
                      module: 'ScriptedLanguageModel',
                      method: 'generateText',
                      reason: new AiError.UnknownError({ description: `Script has no turn ${index + 1}` }),
                    }),
                  )
                : Effect.succeed(toParts(turn, index))
            }),
          streamText: () => Stream.empty,
        })
      }),
    ).pipe(Layer.provideMerge(Layer.sync(ScriptedPrompts, () => []))),
}
