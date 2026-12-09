import { assert, describe, it } from '@effect/vitest'
import { Effect } from 'effect'
import { HtmlLocator, HtmlScene } from 'effect/ui/html/testing'
import { Locator, Story } from 'effect/ui/testing'
import type { Milestone, OverviewView, Source } from '#domain/Overview'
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

  it.effect("shows materials with totals added up from their items, under the document, and opens an item's page", () =>
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(OverviewPanelNoDeps, {})
      s.loaded('overview', generated)
        .expect(Locator.className('document-name'))
        .toHaveText('10.1 · Mark och VA')
        .expect(Locator.className('material-total'))
        .toHaveText('730 m')
        .expect(Locator.text('Other items (1)'))
        .toExist()
        .click(Locator.inside(Locator.className('other-items'), HtmlLocator.role('button', { name: /at page 95/ })))
        .emitted(OverviewEvent.OpenedSource({ source: { documentId: 'doc-101', filename: MARK, page: 95 } }))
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
