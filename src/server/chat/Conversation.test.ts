import { assert, describe, it } from '@effect/vitest'
import { Effect, Layer } from 'effect'
import { citationMarker } from '#domain/Citations'
import { LanguageModelError, NoDocuments, ThreadNotFound } from '#domain/Errors'
import { ScriptedLanguageModel, ScriptedPrompts, type ScriptedTurn } from '../ai/ScriptedLanguageModel.ts'
import { DocumentStore } from '../documents/DocumentStore.ts'
import { Retriever } from '../retrieval/Retriever.ts'
import { ChatAgent } from './ChatAgent.ts'
import { ChatThreads, ChatThreadsMemory } from './ChatThreads.ts'
import { Conversation } from './Conversation.ts'

const documents = [{ filename: '13.3 PM Geoteknik.pdf', pages: ['Jorden består av lera och silt.'] }]

const testLayer = (script: ReadonlyArray<ScriptedTurn>, hasDocuments = true) =>
  Conversation.layer.pipe(
    Layer.provideMerge(ChatThreads.layerMemory({ hasDocuments })),
    Layer.provideMerge(
      ChatAgent.layer.pipe(
        Layer.provideMerge(ScriptedLanguageModel.layer(script)),
        Layer.provide(Retriever.layerMemory),
        Layer.provide(DocumentStore.layerMemory({ documents })),
      ),
    ),
  )

const ask = (threadId: string | null, message: string) => Conversation.use((c) => c.ask({ threadId, message }))

describe('Conversation', () => {
  it.effect('stores the question and the cited answer, and continues the thread with its history', () =>
    Effect.gen(function* () {
      const threadId = yield* ask(null, 'Vilken jord?')
      yield* ask(threadId, 'Och djupet?')
      const { messages } = yield* ChatThreadsMemory
      const prompts = yield* ScriptedPrompts

      assert.deepStrictEqual(
        messages.map((m) => [m.threadId, m.role, m.content]),
        [
          [threadId, 'user', 'Vilken jord?'],
          [threadId, 'assistant', 'Lera och silt [1].'],
          [threadId, 'user', 'Och djupet?'],
          [threadId, 'assistant', 'Det framgår inte.'],
        ],
      )
      assert.deepStrictEqual(messages[1]?.citations, [
        { n: 1, documentId: 'doc-1', filename: '13.3 PM Geoteknik.pdf', page: 1 },
      ])
      assert.deepStrictEqual(
        prompts[2]?.content.map((m) => m.role),
        ['system', 'user', 'assistant', 'user'],
      )
    }).pipe(
      Effect.provide(
        testLayer([
          { toolCalls: [{ name: 'search_documents', params: { query: 'lera' } }] },
          { text: `Lera och silt ${citationMarker('doc-1', 1)}.` },
          { text: 'Det framgår inte.' },
        ]),
      ),
    ),
  )

  it.effect('removes the question again when answering fails', () =>
    Effect.gen(function* () {
      const error = yield* Effect.flip(ask(null, 'Hej'))
      const { messages } = yield* ChatThreadsMemory
      assert.instanceOf(error, LanguageModelError)
      assert.lengthOf(messages, 0)
    }).pipe(Effect.provide(testLayer([]))),
  )

  it.effect('refuses unknown threads and asking before any documents exist', () =>
    Effect.gen(function* () {
      assert.deepStrictEqual(yield* Effect.flip(ask('thread-x', 'Hej')), new ThreadNotFound({ threadId: 'thread-x' }))
    }).pipe(Effect.provide(testLayer([]))),
  )

  it.effect('fails with NoDocuments before anything is processed', () =>
    Effect.gen(function* () {
      assert.deepStrictEqual(yield* Effect.flip(ask(null, 'Hej')), new NoDocuments())
    }).pipe(Effect.provide(testLayer([], false))),
  )

  it.effect('shows each step as a draft, and the stored answer replaces it', () =>
    Effect.gen(function* () {
      yield* ask(null, 'Vilken jord?')
      const { drafts, savedDrafts } = yield* ChatThreadsMemory
      assert.deepStrictEqual(
        savedDrafts.map((d) => d.activity),
        ['Searching for “lera”', null],
      )
      assert.strictEqual(drafts.size, 0)
    }).pipe(
      Effect.provide(
        testLayer([
          { toolCalls: [{ name: 'search_documents', params: { query: 'lera' } }] },
          { text: `Lera och silt ${citationMarker('doc-1', 1)}.` },
        ]),
      ),
    ),
  )

  it.effect('removes the draft with the question when answering fails partway', () =>
    Effect.gen(function* () {
      yield* Effect.flip(ask(null, 'Vilken jord?'))
      const { drafts, savedDrafts, messages } = yield* ChatThreadsMemory
      assert.isAbove(savedDrafts.length, 0)
      assert.strictEqual(drafts.size, 0)
      assert.lengthOf(messages, 0)
    }).pipe(Effect.provide(testLayer([{ toolCalls: [{ name: 'search_documents', params: { query: 'lera' } }] }]))),
  )
})
