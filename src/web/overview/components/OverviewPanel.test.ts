import { assert, describe, it } from '@effect/vitest'
import { Effect } from 'effect'
import { HtmlLocator, HtmlScene } from 'effect/ui/html/testing'
import { Locator, Story } from 'effect/ui/testing'
import type { Milestone, OverviewView, Source } from '#domain/Overview'
import type { RevisionChanges } from '#domain/QuantityChanges'
import { OverviewEvent, OverviewMessage } from './OverviewMessage.ts'
import { GenerateOverview, OverviewPanelNoDeps } from './OverviewPanel.ts'

const AF = '09.1 AF Ekalunds Industriområde.pdf'
const KFU = 'KFU 2 Ändrings PM 2025-05-21.pdf'
const source = (filename: string, page: number, quote: string): Source => ({
  documentId: filename === AF ? 'doc-af' : 'doc-kfu',
  filename,
  page,
  quote,
})

const milestone = (fields: Pick<Milestone, 'kind' | 'label' | 'date' | 'when'>, from = source(AF, 29, 'senast')) => ({
  ...fields,
  changedBy: from.filename === KFU ? 'KFU 2' : null,
  source: from,
})

const MARK = '10.1 - Ej prissatt mängdbeskrivning Mark och VA rev. 2025-05-13.pdf'

const OLD_MARK = '10.1 - Ej prissatt mängdbeskrivning Mark och VA.pdf'

const revision: RevisionChanges = {
  current: { documentId: 'doc-101', filename: MARK, revisedOn: '2025-05-13' },
  previous: { documentId: 'doc-101-old', filename: OLD_MARK, revisedOn: null },
  revision: 'A',
  codes: [
    {
      code: 'CEC.3111',
      heading: 'Kringfyllning för va-ledning',
      items: [
        {
          text: 'Fall A',
          unit: 'm3',
          before: { quantity: 21000, page: 52 },
          after: { quantity: 24900, page: 52 },
          marked: true,
          unitAssumed: false,
        },
        {
          text: 'Fall B',
          unit: 'm3',
          before: { quantity: 5110, page: 52 },
          after: { quantity: 1210, page: 52 },
          marked: true,
          unitAssumed: false,
        },
      ],
      totals: [{ unit: 'm3', before: 26110, after: 26110 }],
    },
    {
      code: 'CEB.11222',
      heading: 'Fyllning kategori B med bland- och finkornig jord',
      items: [
        {
          text: 'Fall A',
          unit: 'm3',
          before: { quantity: 8224, page: 46 },
          after: { quantity: 18924, page: 47 },
          marked: true,
          unitAssumed: true,
        },
        {
          text: 'Fall A krossat berg',
          unit: 'm3',
          before: { quantity: 10700, page: 46 },
          after: null,
          marked: true,
          unitAssumed: false,
        },
      ],
      totals: [{ unit: 'm3', before: 18924, after: 18924 }],
    },
    {
      code: 'DCK.252',
      heading: 'Erosionsskydd av jord- och krossmaterial i vatten',
      items: [
        {
          text: 'Fall A',
          unit: 'm3',
          before: null,
          after: { quantity: 2000, page: 71 },
          marked: false,
          unitAssumed: false,
        },
      ],
      totals: [{ unit: 'm3', before: 0, after: 2000 }],
    },
  ],
}
const pipeItem = (id: number, text: string, quantity: number) => ({
  id,
  documentId: 'doc-101',
  filename: MARK,
  code: 'PBB.421',
  heading: 'Ledning av betongrör',
  text,
  unit: 'm' as const,
  quantity,
  page: 95,
})

const empty = { status: 'missing' as const, error: null, dropped: 0, facts: null }

const generated: OverviewView = {
  jobId: 'job-1',
  project: {
    status: 'done',
    error: null,
    dropped: 1,
    facts: {
      projectName: { value: 'Ekalunds Industriområde', source: source(AF, 4, 'Ekalunds Industriområde') },
      description: null,
      client: { value: 'Ljungby Kommun', source: source(AF, 3, 'Ljungby Kommun') },
      contractForm: null,
      paymentForm: null,
      sites: [
        { name: 'Myrebobacken', role: 'deposit', description: 'Deposit area', source: source(AF, 19, 'Myrebobacken') },
      ],
    },
  },
  timeline: {
    status: 'done',
    error: null,
    dropped: 0,
    facts: {
      milestones: [
        milestone({ kind: 'bidValidity', label: 'Bid validity', date: null, when: '120 dagar från sista anbudsdag' }),
        milestone({ kind: 'completion', label: 'Completion', date: '2027-05-21', when: 'senast 2027-05-21' }),
        milestone(
          { kind: 'other', label: 'Security', date: null, when: 'senast vid startmöte' },
          source(KFU, 1, 'startmöte'),
        ),
      ],
    },
  },
  quantities: {
    status: 'done',
    error: null,
    dropped: 0,
    facts: {
      disciplines: [
        {
          key: '10.1-P',
          heading: 'Apparater, ledningar m m i rörsystem',
          name: 'Pipes and utilities',
          filename: MARK,
          items: [pipeItem(1, 'D150BTG', 680), pipeItem(2, 'D225BTG', 50), pipeItem(3, 'Spolning', 1000)],
          materials: [
            {
              name: 'Concrete pipes',
              description: 'Laid in trench.',
              itemIds: [1, 2],
              totals: [{ unit: 'm', quantity: 730 }],
            },
          ],
        },
      ],
      revisions: [revision],
    },
  },
}

describe('OverviewPanel', () => {
  it.effect('asks for every section when nothing is generated, and for one section on regenerate', () =>
    Effect.gen(function* () {
      const s = yield* Story.make(OverviewPanelNoDeps, {})
      s.loaded('overview', { jobId: 'job-1', project: empty, timeline: empty, quantities: empty })
        .send(OverviewMessage.ClickedGenerate({ sections: [] }))
        .expectExact(GenerateOverview.make({ sections: [] }))
      assert.isTrue(s.model.requesting)
      s.resolve(GenerateOverview, OverviewMessage.SucceededGenerate())
        .send(OverviewMessage.ClickedGenerate({ sections: ['timeline'] }))
        .expectExact(GenerateOverview.make({ sections: ['timeline'] }))
        .resolve(GenerateOverview, OverviewMessage.FailedGenerate({ reason: 'No documents' }))
      assert.deepStrictEqual(s.model, { requesting: false, error: 'No documents' })
    }),
  )

  it.effect('shows each fact with its source, groups milestones by phase and opens the cited page', () =>
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(OverviewPanelNoDeps, {})
      s.loaded('overview', generated)
        .expect(Locator.className('unstated'))
        .toHaveCount(3)
        .expect(Locator.text('Deposits and storage'))
        .toExist()
        .expect(Locator.className('phase'))
        .toHaveCount(3)
        .expect(Locator.className('dated'))
        .toHaveText(/2027-05-21.*Completion.*senast 2027-05-21/)
        .expect(Locator.text('Changed by KFU 2'))
        .toExist()
        .expect(Locator.text('1 fact was left out: the quote given for it is not on the cited page.'))
        .toExist()
        .click(HtmlLocator.role('button', { name: 'Open 09.1 AF Ekalunds Industriområde.pdf at page 3' }))
        .emitted(OverviewEvent.OpenedSource({ source: { documentId: 'doc-af', filename: AF, page: 3 } }))
    }),
  )

  it.effect('summarises quantities as discipline links that open the Quantities tab', () =>
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(OverviewPanelNoDeps, {})
      s.loaded('overview', generated)
        .expect(Locator.className('material'))
        .toHaveCount(0)
        .expect(Locator.className('discipline-link'))
        .toHaveText(/Pipes and utilities.*1 material · 3 items/)
        .click(HtmlLocator.role('button', { name: 'Pipes and utilities' }))
        .emitted(OverviewEvent.OpenedQuantities({ key: '10.1-P' }))
        .click(HtmlLocator.role('button', { name: 'Open quantities →' }))
        .emitted(OverviewEvent.OpenedQuantities({ key: null }))
        .click(HtmlLocator.role('button', { name: /^Rev\. A \(2025-05-13\) changed 5 quantities in 3 codes/ }))
        .emitted(OverviewEvent.OpenedQuantities({ key: 'changes-doc-101' }))
    }),
  )

  it.effect('shows a running section as busy and a failed one with its reason and a retry', () =>
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(OverviewPanelNoDeps, {})
      s.loaded('overview', {
        jobId: 'job-1',
        project: { ...empty, status: 'running' },
        timeline: { ...empty, status: 'failed', error: 'The language model request failed: timeout' },
        quantities: empty,
      })
        .expect(Locator.text('Reading the AF, the change memos and the first page of every document…'))
        .toExist()
        .expect(HtmlLocator.role('alert'))
        .toHaveText('The language model request failed: timeout')
        .expect(HtmlLocator.role('button', { name: 'Regenerate' }))
        .toBeDisabled()
        .click(HtmlLocator.role('button', { name: 'Try again' }))
        .expectExact(GenerateOverview.make({ sections: ['timeline'] }))
        .resolve(GenerateOverview, OverviewMessage.SucceededGenerate())
    }),
  )
})
