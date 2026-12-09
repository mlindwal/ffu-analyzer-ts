import { Context, Effect, Layer, Stream } from 'effect'
import { AiError, LanguageModel, type Prompt, type Response } from 'effect/ai'

export type ScriptedTurn =
  | { readonly text: string }
  | { readonly toolCalls: ReadonlyArray<{ readonly name: string; readonly params: unknown }>; readonly text?: string }

const usage = { inputTokens: { total: 0 }, outputTokens: { total: 0 } } as const

export const STREAMED_DELTA_LENGTH = 7

const deltasOf = (text: string): Array<string> =>
  Array.from({ length: Math.ceil(text.length / STREAMED_DELTA_LENGTH) }, (_, i) =>
    text.slice(i * STREAMED_DELTA_LENGTH, (i + 1) * STREAMED_DELTA_LENGTH),
  )

const toolCallParts = (turn: ScriptedTurn, index: number): Array<Response.ToolCallPartEncoded> =>
  'toolCalls' in turn
    ? turn.toolCalls.map(
        (call, i): Response.ToolCallPartEncoded => ({
          type: 'tool-call',
          id: `call-${index}-${i}`,
          name: call.name,
          params: call.params,
        }),
      )
    : []

const finishPart = (turn: ScriptedTurn): Response.FinishPartEncoded => ({
  type: 'finish',
  reason: 'toolCalls' in turn ? 'tool-calls' : 'stop',
  usage,
})

const toParts = (turn: ScriptedTurn, index: number): Array<Response.PartEncoded> => [
  ...(turn.text === undefined ? [] : [{ type: 'text' as const, text: turn.text }]),
  ...toolCallParts(turn, index),
  finishPart(turn),
]

const toStreamParts = (turn: ScriptedTurn, index: number): Array<Response.StreamPartEncoded> => {
  const id = `text-${index}`
  const text: Array<Response.StreamPartEncoded> =
    turn.text === undefined
      ? []
      : [
          { type: 'text-start', id },
          ...deltasOf(turn.text).map((delta): Response.StreamPartEncoded => ({ type: 'text-delta', id, delta })),
          { type: 'text-end', id },
        ]
  return [...text, ...toolCallParts(turn, index), finishPart(turn)]
}

export class ScriptedPrompts extends Context.Service<ScriptedPrompts, Array<Prompt.Prompt>>()(
  'ffu-analyzer-ts/server/ai/ScriptedLanguageModel/ScriptedPrompts',
) {}

const missingTurn = (method: string, index: number) =>
  AiError.make({
    module: 'ScriptedLanguageModel',
    method,
    reason: new AiError.UnknownError({ description: `Script has no turn ${index + 1}` }),
  })

export const ScriptedLanguageModel = {
  layer: (script: ReadonlyArray<ScriptedTurn>): Layer.Layer<LanguageModel.LanguageModel | ScriptedPrompts> =>
    Layer.effect(
      LanguageModel.LanguageModel,
      Effect.gen(function* () {
        const prompts = yield* ScriptedPrompts
        const nextTurn = (prompt: Prompt.Prompt) => {
          const index = prompts.length
          prompts.push(prompt)
          return { index, turn: script[index] }
        }
        return yield* LanguageModel.make({
          generateText: (options) =>
            Effect.suspend(() => {
              const { index, turn } = nextTurn(options.prompt)
              return turn === undefined
                ? Effect.fail(missingTurn('generateText', index))
                : Effect.succeed(toParts(turn, index))
            }),
          streamText: (options) =>
            Stream.suspend(() => {
              const { index, turn } = nextTurn(options.prompt)
              return turn === undefined
                ? Stream.fail(missingTurn('streamText', index))
                : Stream.fromIterable(toStreamParts(turn, index))
            }),
        })
      }),
    ).pipe(Layer.provideMerge(Layer.sync(ScriptedPrompts, () => []))),
}
