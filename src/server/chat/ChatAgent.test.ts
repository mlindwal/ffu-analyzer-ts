import { assert, describe, it } from '@effect/vitest'
import { Effect, Layer } from 'effect'
import type { Prompt } from 'effect/ai'
import { LanguageModelError, ToolStepLimitExceeded } from '#domain/Errors'
import { ScriptedLanguageModel, ScriptedPrompts, type ScriptedTurn } from '../ai/ScriptedLanguageModel.ts'
import { DocumentStore } from '../documents/DocumentStore.ts'
import { ChatAgent, MAX_TOOL_STEPS } from './ChatAgent.ts'

const documents = [
  { filename: '09.1 AF Ekalunds Industriområde.pdf', pages: ['Anbud ska vara inlämnat senast 2025-06-02.'] },
  { filename: '13.3 PM Geoteknik.pdf', pages: ['Lera och silt.'] },
]

const testLayer = (script: ReadonlyArray<ScriptedTurn>) =>
  ChatAgent.layer.pipe(
    Layer.provideMerge(ScriptedLanguageModel.layer(script)),
    Layer.provideMerge(DocumentStore.layerMemory({ documents })),
  )

const toolResults = (prompt: Prompt.Prompt | undefined) =>
  (prompt?.content ?? []).flatMap((message) =>
    message.role === 'tool' ? message.content.filter((part) => part.type === 'tool-result') : [],
  )

const ask = (message: string) => ChatAgent.use((agent) => agent.answer({ message, history: [] }))

describe('ChatAgent', () => {
  it.effect('lists the documents by their real ids in the system prompt', () =>
    Effect.gen(function* () {
      const answer = yield* ask('Vilka dokument finns?')
      const [prompt] = yield* ScriptedPrompts

      assert.strictEqual(answer, 'Två dokument.')
      const system = prompt?.content[0]
      assert.strictEqual(system?.role, 'system')
      assert.include(String(system?.content), 'doc-1: 09.1 AF Ekalunds Industriområde.pdf')
      assert.include(String(system?.content), 'doc-2: 13.3 PM Geoteknik.pdf')
    }).pipe(Effect.provide(testLayer([{ text: 'Två dokument.' }]))),
  )

  it.effect('reads a document through the tool and answers from it', () =>
    Effect.gen(function* () {
      const answer = yield* ask('När är sista anbudsdag?')
      const prompts = yield* ScriptedPrompts

      assert.strictEqual(answer, 'Sista anbudsdag är 2025-06-02.')
      assert.strictEqual(prompts.length, 2)
      const [result] = toolResults(prompts[1])
      assert.strictEqual(result?.isFailure, false)
      assert.strictEqual(result?.result, '--- Sida 1 ---\nAnbud ska vara inlämnat senast 2025-06-02.')
    }).pipe(
      Effect.provide(
        testLayer([
          { toolCalls: [{ name: 'read_document', params: { document_id: 'doc-1' } }] },
          { text: 'Sista anbudsdag är 2025-06-02.' },
        ]),
      ),
    ),
  )

  it.effect('tells the model when a document id does not exist, instead of failing the answer', () =>
    Effect.gen(function* () {
      const answer = yield* ask('Läs dokument 7')
      const prompts = yield* ScriptedPrompts

      assert.strictEqual(answer, 'Det dokumentet finns inte.')
      const [result] = toolResults(prompts[1])
      assert.strictEqual(result?.isFailure, true)
      assert.deepInclude(result?.result as object, { _tag: 'DocumentNotFound', documentId: '7' })
    }).pipe(
      Effect.provide(
        testLayer([
          { toolCalls: [{ name: 'read_document', params: { document_id: '7' } }] },
          { text: 'Det dokumentet finns inte.' },
        ]),
      ),
    ),
  )

  it.effect('passes earlier turns to the model', () =>
    Effect.gen(function* () {
      yield* ChatAgent.use((agent) =>
        agent.answer({
          message: 'Och geotekniken?',
          history: [
            { role: 'user', content: 'Vad säger AF?' },
            { role: 'assistant', content: 'AF anger sista anbudsdag.' },
          ],
        }),
      )
      const [prompt] = yield* ScriptedPrompts
      assert.deepStrictEqual(
        prompt?.content.map((message) => message.role),
        ['system', 'user', 'assistant', 'user'],
      )
    }).pipe(Effect.provide(testLayer([{ text: 'Lera och silt.' }]))),
  )

  it.effect(`gives up after ${MAX_TOOL_STEPS} tool steps`, () =>
    Effect.gen(function* () {
      const error = yield* Effect.flip(ask('Läs allt'))
      assert.deepStrictEqual(error, new ToolStepLimitExceeded({ steps: MAX_TOOL_STEPS }))
    }).pipe(
      Effect.provide(
        testLayer(
          Array.from({ length: MAX_TOOL_STEPS }, () => ({
            toolCalls: [{ name: 'read_document', params: { document_id: 'doc-2' } }],
          })),
        ),
      ),
    ),
  )

  it.effect('reports model failures as LanguageModelError', () =>
    Effect.gen(function* () {
      const error = yield* Effect.flip(ask('Hej'))
      assert.instanceOf(error, LanguageModelError)
      assert.include(error.message, 'Script has no turn 1')
    }).pipe(Effect.provide(testLayer([]))),
  )
})
