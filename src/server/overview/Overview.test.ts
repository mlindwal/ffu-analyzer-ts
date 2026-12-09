import { assert, describe, it } from '@effect/vitest'
import { Effect, Layer, Schema } from 'effect'
import type { Prompt } from 'effect/ai'
import { ProjectFacts, TimelineFacts } from '#domain/Overview'
import { QuantityFacts } from '#domain/Quantities'
import { ScriptedLanguageModel, ScriptedPrompts, type ScriptedTurn } from '../ai/ScriptedLanguageModel.ts'
import { DocumentStore, type JobId } from '../documents/DocumentStore.ts'
import { Overview } from './Overview.ts'
import { OverviewExtractor } from './OverviewExtractor.ts'
import { OverviewSections, OverviewSectionsMemory, type SectionRun } from './OverviewSections.ts'

const documents = [
  {
    filename: '09.1 AF Ekalunds Industriområde.pdf',
    pages: ['AFA.12 Beställare\nLjungby Kommun', 'AFC.45 Färdigställandetider\nfärdigställda senast 2027-05-21.'],
  },
  { filename: 'KFU 1 Ändrings PM 2025-05-13.pdf', pages: ['Förtydligande vattendrag'] },
  { filename: '13.5 Upplag Myrebobacken.pdf', pages: ['Upplag Myrebobacken', 'Sida två'] },
  {
    filename: '10.1 - Ej prissatt mängdbeskrivning Mark och VA.pdf',
    pages: [
      '2025-02-13\nP APPARATER, LEDNINGAR M M I RÖRSYSTEM\nPBB.421 Ledning av betongrör\nD150BTG m 600',
      'D225BTG m 50\nTRUMÖGA 150BTG st 28',
    ],
  },
  {
    filename: '10.1 - Ej prissatt mängdbeskrivning Mark och VA rev. 2025-05-13.pdf',
    pages: [
      '2025-02-13 A\nP APPARATER, LEDNINGAR M M I RÖRSYSTEM\nPBB.421 Ledning av betongrör\nA D150BTG m 680',
      'D225BTG m 50\nTRUMÖGA 150BTG st 28',
    ],
  },
]

const source = (documentId: string, page: number, quote: string) => ({
  documentId,
  filename: 'as the model wrote it',
  page,
  quote,
})

const timeline: TimelineFacts = {
  milestones: [
    {
      kind: 'completion',
      label: 'Completion',
      date: '2027-05-21',
      when: 'senast 2027-05-21',
      changedBy: null,
      source: source('doc-1', 2, 'färdigställda senast 2027-05-21'),
    },
    {
      kind: 'start',
      label: 'Start',
      date: '2025-08',
      when: 'senast 2025-08',
      changedBy: null,
      source: source('doc-1', 2, 'påbörjas senast 2025-08'),
    },
  ],
}

const project: ProjectFacts = {
  projectName: null,
  description: null,
  client: { value: 'Ljungby kommun', source: source('doc-1', 1, 'Beställare Ljungby Kommun') },
  contractForm: null,
  paymentForm: null,
  sites: [
    {
      name: 'Myrebobacken',
      role: 'deposit',
      description: 'Deposit',
      source: source('doc-3', 1, 'Upplag Myrebobacken'),
    },
  ],
}

const userText = (prompt: Prompt.Prompt | undefined) =>
  (prompt?.content ?? [])
    .flatMap((message) =>
      message.role === 'user' ? message.content.flatMap((part) => (part.type === 'text' ? [part.text] : [])) : [],
    )
    .join('\n')

const encodeJson = Schema.encodeSync(Schema.fromJsonString(Schema.Unknown))
const reply = (facts: unknown): ScriptedTurn => ({ text: encodeJson(facts) })

const testLayer = (script: ReadonlyArray<ScriptedTurn>, current = true) =>
  Overview.layer.pipe(
    Layer.provide(OverviewExtractor.layer),
    Layer.provideMerge(ScriptedLanguageModel.layer(script)),
    Layer.provideMerge(OverviewSections.layerMemory({ current })),
    Layer.provide(DocumentStore.layerMemory({ documents })),
  )

const run = (section: SectionRun['section']): SectionRun => ({ jobId: 'job-1' as JobId, section, run: 1 })
const generate = (section: SectionRun['section']) => Overview.use((overview) => overview.generate(run(section)))

const decodeTimeline = Schema.decodeUnknownSync(Schema.fromJsonString(TimelineFacts))
const decodeProject = Schema.decodeUnknownSync(Schema.fromJsonString(ProjectFacts))
const decodeQuantities = Schema.decodeUnknownSync(Schema.fromJsonString(QuantityFacts))

describe('Overview', () => {
  it.effect('reads the AF and change memos for the timeline and keeps only milestones quoted from their page', () =>
    Effect.gen(function* () {
      yield* generate('timeline')
      const [prompt] = yield* ScriptedPrompts
      const pages = userText(prompt)
      assert.include(pages, '<page document="doc-1" file="09.1 AF Ekalunds Industriområde.pdf" page="2">')
      assert.include(pages, '<page document="doc-2" file="KFU 1 Ändrings PM 2025-05-13.pdf" page="1">')
      assert.notInclude(pages, 'Myrebobacken')

      const { finished } = yield* OverviewSectionsMemory
      const [[, outcome] = []] = finished
      assert.strictEqual(outcome?.status, 'done')
      if (outcome?.status !== 'done') return
      assert.strictEqual(outcome.dropped, 1)
      const kept = decodeTimeline(outcome.content).milestones
      assert.deepStrictEqual(
        kept.map((m) => [m.kind, m.date, m.source.filename]),
        [['completion', '2027-05-21', '09.1 AF Ekalunds Industriområde.pdf']],
      )
    }).pipe(Effect.provide(testLayer([reply(timeline)]))),
  )

  it.effect('reads the first page of other documents for the project and stores the real filenames', () =>
    Effect.gen(function* () {
      yield* generate('project')
      const [prompt] = yield* ScriptedPrompts
      const pages = userText(prompt)
      assert.include(pages, 'Upplag Myrebobacken')
      assert.notInclude(pages, 'Sida två')
      const { finished } = yield* OverviewSectionsMemory
      const [[, outcome] = []] = finished
      if (outcome?.status !== 'done') return assert.fail(`expected done, got ${outcome?.status}`)
      const facts = decodeProject(outcome.content)
      assert.strictEqual(facts.client?.source.filename, '09.1 AF Ekalunds Industriområde.pdf')
      assert.deepStrictEqual(
        facts.sites.map((site) => [site.name, site.source.filename]),
        [['Myrebobacken', '13.5 Upplag Myrebobacken.pdf']],
      )
    }).pipe(Effect.provide(testLayer([reply(project)]))),
  )

  it.effect('records a failed section with a readable reason', () =>
    Effect.gen(function* () {
      yield* generate('timeline')
      const { finished } = yield* OverviewSectionsMemory
      const [[, outcome] = []] = finished
      assert.strictEqual(outcome?.status, 'failed')
      if (outcome?.status === 'failed') assert.include(outcome.error, 'The language model request failed')
    }).pipe(Effect.provide(testLayer([]))),
  )

  it.effect('does nothing for a run that a newer request or project has replaced', () =>
    Effect.gen(function* () {
      yield* generate('timeline')
      assert.lengthOf(yield* ScriptedPrompts, 0)
      assert.lengthOf((yield* OverviewSectionsMemory).finished, 0)
    }).pipe(Effect.provide(testLayer([reply(timeline)], false))),
  )

  it.effect('parses the quantity lists, lets the model group item ids only, and adds the quantities up itself', () =>
    Effect.gen(function* () {
      yield* generate('quantities')
      const [prompt] = yield* ScriptedPrompts
      const items = userText(prompt)
      assert.include(items, '#1 | PBB.421 Ledning av betongrör | D150BTG | 680 m')
      assert.include(items, '#3 | PBB.421 Ledning av betongrör | TRUMÖGA 150BTG | 28 st')
      assert.notInclude(items, 'Ljungby')

      const { finished } = yield* OverviewSectionsMemory
      const [[, outcome] = []] = finished
      if (outcome?.status !== 'done') return assert.fail(`expected done, got ${outcome?.status}`)
      assert.strictEqual(outcome.dropped, 1)
      const [discipline] = decodeQuantities(outcome.content).disciplines
      assert.deepStrictEqual(
        [discipline?.key, discipline?.name, discipline?.items.length],
        ['10.1-P', 'Pipes and utilities', 3],
      )
      assert.deepStrictEqual(
        discipline?.materials.map((m) => [m.name, m.totals]),
        [['Concrete pipes', [{ unit: 'm', quantity: 730 }]]],
      )
      const [changes] = decodeQuantities(outcome.content).revisions
      assert.deepStrictEqual(
        [changes?.previous.filename, changes?.revision, changes?.codes.map((code) => [code.code, code.items])],
        [
          '10.1 - Ej prissatt mängdbeskrivning Mark och VA.pdf',
          'A',
          [
            [
              'PBB.421',
              [
                {
                  text: 'D150BTG',
                  unit: 'm',
                  before: { quantity: 600, page: 1 },
                  after: { quantity: 680, page: 1 },
                  marked: true,
                  unitAssumed: false,
                },
              ],
            ],
          ],
        ],
      )
    }).pipe(
      Effect.provide(
        testLayer([
          reply({
            name: 'Pipes and utilities',
            materials: [{ name: 'Concrete pipes', description: 'In trench.', itemIds: [1, 2, 99] }],
          }),
        ]),
      ),
    ),
  )
})
