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
}

describe('OverviewPanel', () => {
  it.effect('asks for every section when nothing is generated, and for one section on regenerate', () =>
    Effect.gen(function* () {
      const s = yield* Story.make(OverviewPanelNoDeps, {})
      s.loaded('overview', { jobId: 'job-1', project: empty, timeline: empty })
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

  it.effect('shows a running section as busy and a failed one with its reason and a retry', () =>
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(OverviewPanelNoDeps, {})
      s.loaded('overview', {
        jobId: 'job-1',
        project: { ...empty, status: 'running' },
        timeline: { ...empty, status: 'failed', error: 'The language model request failed: timeout' },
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
