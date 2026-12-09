import { assert, describe, it } from '@effect/vitest'
import { Effect, Layer, Ref, Schema } from 'effect'
import type { Prompt } from 'effect/ai'
import type { AnswerDraft } from '#domain/Chat'
import { citationMarker } from '#domain/Citations'
import { LanguageModelError, ToolStepLimitExceeded } from '#domain/Errors'
import { ScriptedLanguageModel, ScriptedPrompts, type ScriptedTurn } from '../ai/ScriptedLanguageModel.ts'
import { DocumentStore } from '../documents/DocumentStore.ts'
import { Retriever } from '../retrieval/Retriever.ts'
import { ChatAgent, MAX_PAGES_PER_READ, MAX_TOOL_STEPS } from './ChatAgent.ts'

const documentsInIdOrder = [
  {
    filename: '13.7 Sysselsättningskrav.pdf',
    pages: [
      'Leverantören ska under avtalsperioden erbjuda tjänst för 1 person i visstidsanställning.',
      'Rapportering av sysselsättningskrav sker kvartalsvis.',
    ],
  },
  { filename: '10.1 - Ej prissatt mängdbeskrivning Mark och VA.pdf', pages: ['Schakt 120 m3.'] },
  { filename: '10.1 - Ej prissatt mängdbeskrivning Mark och VA rev. 2025-05-13.pdf', pages: ['Schakt 140 m3.'] },
  {
    filename: 'AF 09.1 Administrativa föreskrifter.pdf',
    pages: Array.from({ length: 20 }, (_, i) => `AF sida ${i + 1}`),
  },
]

const testLayer = (script: ReadonlyArray<ScriptedTurn>) =>
  ChatAgent.layer.pipe(
    Layer.provideMerge(ScriptedLanguageModel.layer(script)),
    Layer.provide(Retriever.layerMemory),
    Layer.provideMerge(DocumentStore.layerMemory({ documents: documentsInIdOrder })),
  )

const toolResults = (prompt: Prompt.Prompt | undefined) =>
  (prompt?.content ?? []).flatMap((message) =>
    message.role === 'tool' ? message.content.filter((part) => part.type === 'tool-result') : [],
  )

const decodePagesRead = Schema.decodeUnknownSync(
  Schema.Struct({ pages: Schema.Array(Schema.Struct({ page: Schema.Number })) }),
)

const ask = (message: string) => ChatAgent.use((agent) => agent.answer({ message, history: [] }))

const askWatchingProgress = (message: string) =>
  Effect.gen(function* () {
    const drafts = yield* Ref.make<ReadonlyArray<AnswerDraft>>([])
    const answer = yield* ChatAgent.use((agent) =>
      agent.answer({ message, history: [], onProgress: (draft) => Ref.update(drafts, (all) => [...all, draft]) }),
    )
    return { answer, drafts: yield* Ref.get(drafts) }
  })

describe('ChatAgent', () => {
  it.effect('lists documents with page counts and marks superseded revisions', () =>
    Effect.gen(function* () {
      yield* ask('Vilka dokument finns?')
      const [prompt] = yield* ScriptedPrompts
      const system = String(prompt?.content[0]?.content)
      assert.include(system, 'doc-1: 13.7 Sysselsättningskrav.pdf (2 pages)')
      assert.include(system, 'doc-2: 10.1 - Ej prissatt mängdbeskrivning Mark och VA.pdf (1 pages, SUPERSEDED')
      assert.include(
        system,
        'doc-3: 10.1 - Ej prissatt mängdbeskrivning Mark och VA rev. 2025-05-13.pdf (1 pages, revised 2025-05-13)',
      )
    }).pipe(Effect.provide(testLayer([{ text: 'Fyra dokument.' }]))),
  )

  it.effect('searches, then cites the pages it found', () =>
    Effect.gen(function* () {
      const answer = yield* ask('Vilka sysselsättningskrav finns?')
      const prompts = yield* ScriptedPrompts

      const [search] = toolResults(prompts[1])
      assert.strictEqual(search?.name, 'search_documents')
      assert.deepInclude(search?.result as object, {
        results: [
          {
            documentId: 'doc-1',
            filename: '13.7 Sysselsättningskrav.pdf',
            page: 2,
            isLatest: true,
            text: 'Rapportering av sysselsättningskrav sker kvartalsvis.',
          },
        ],
      })
      assert.deepStrictEqual(answer, {
        text: 'Rapportering sker kvartalsvis [1].',
        citations: [{ n: 1, documentId: 'doc-1', filename: '13.7 Sysselsättningskrav.pdf', page: 2 }],
      })
    }).pipe(
      Effect.provide(
        testLayer([
          { toolCalls: [{ name: 'search_documents', params: { query: 'sysselsättningskrav' } }] },
          { text: `Rapportering sker kvartalsvis ${citationMarker('doc-1', 2)}.` },
        ]),
      ),
    ),
  )

  it.effect('drops citations of pages no tool returned', () =>
    Effect.gen(function* () {
      const answer = yield* ask('Vad gäller?')
      assert.deepStrictEqual(answer, { text: 'Heltidstjänst krävs.', citations: [] })
    }).pipe(Effect.provide(testLayer([{ text: `Heltidstjänst krävs ${citationMarker('doc-1', 1)}.` }]))),
  )

  it.effect(`reads at most ${MAX_PAGES_PER_READ} pages per call, and those pages can be cited`, () =>
    Effect.gen(function* () {
      const answer = yield* ask('Vad står i AF?')
      const prompts = yield* ScriptedPrompts
      const [read] = toolResults(prompts[1])
      const pages = decodePagesRead(read?.result).pages.map((p) => p.page)
      assert.deepStrictEqual(pages, [3, 4, 5, 6, 7, 8])
      assert.deepStrictEqual(
        answer.citations.map((c) => c.page),
        [8],
      )
    }).pipe(
      Effect.provide(
        testLayer([
          { toolCalls: [{ name: 'read_pages', params: { document_id: 'doc-4', first_page: 3, last_page: 20 } }] },
          { text: `Se AF ${citationMarker('doc-4', 8)} och ${citationMarker('doc-4', 9)}.` },
        ]),
      ),
    ),
  )

  it.effect('tells the model when a document id does not exist, instead of failing the answer', () =>
    Effect.gen(function* () {
      const answer = yield* ask('Läs dokument 7')
      const prompts = yield* ScriptedPrompts
      const [result] = toolResults(prompts[1])
      assert.strictEqual(result?.isFailure, true)
      assert.deepInclude(result?.result as object, { _tag: 'DocumentNotFound', documentId: '7' })
      assert.strictEqual(answer.text, 'Det dokumentet finns inte.')
    }).pipe(
      Effect.provide(
        testLayer([
          { toolCalls: [{ name: 'read_pages', params: { document_id: '7', first_page: 1, last_page: 1 } }] },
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
      const error = yield* Effect.flip(ask('Sök allt'))
      assert.deepStrictEqual(error, new ToolStepLimitExceeded({ steps: MAX_TOOL_STEPS }))
    }).pipe(
      Effect.provide(
        testLayer(
          Array.from({ length: MAX_TOOL_STEPS }, () => ({
            toolCalls: [{ name: 'search_documents', params: { query: 'schakt' } }],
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

  it.effect('reports what it searches and reads, then the answer as it is written, with its chips', () =>
    Effect.gen(function* () {
      const { answer, drafts } = yield* askWatchingProgress('Hur rapporteras kravet?')
      const activities = [...new Set(drafts.map((d) => d.activity))]
      assert.deepStrictEqual(activities, [
        'Searching for “sysselsättningskrav”',
        'Reading 13.7 Sysselsättningskrav.pdf, pages 1–2',
        null,
      ])
      const written = drafts.filter((d) => d.activity === null)
      assert.isAbove(written.length, 3)
      for (const draft of written) assert.notInclude(draft.text, '[[')
      assert.deepStrictEqual(written.at(-1), { ...answer, activity: null })
      assert.deepStrictEqual(written.at(-1)?.citations, [
        { n: 1, documentId: 'doc-1', filename: '13.7 Sysselsättningskrav.pdf', page: 2 },
      ])
    }).pipe(
      Effect.provide(
        testLayer([
          { toolCalls: [{ name: 'search_documents', params: { query: 'sysselsättningskrav' } }] },
          { toolCalls: [{ name: 'read_pages', params: { document_id: 'doc-1', first_page: 1, last_page: 2 } }] },
          { text: `Rapportering sker kvartalsvis ${citationMarker('doc-1', 2)}.` },
        ]),
      ),
    ),
  )

  it.effect('takes back text written before a tool call, so only the answer itself is shown', () =>
    Effect.gen(function* () {
      const { answer, drafts } = yield* askWatchingProgress('Vad gäller?')
      const afterSearch = drafts.slice(drafts.findIndex((d) => d.activity !== null))
      assert.deepInclude(afterSearch[0], { text: '', activity: 'Searching for “krav”' })
      assert.notInclude(drafts.at(-1)?.text ?? '', 'Jag söker')
      assert.strictEqual(answer.text, 'Heltidstjänst krävs.')
    }).pipe(
      Effect.provide(
        testLayer([
          { text: 'Jag söker först. ', toolCalls: [{ name: 'search_documents', params: { query: 'krav' } }] },
          { text: 'Heltidstjänst krävs.' },
        ]),
      ),
    ),
  )
})
