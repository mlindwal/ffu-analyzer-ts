import { assert, describe, it } from '@effect/vitest'
import { Effect } from 'effect'
import { HtmlLocator, HtmlScene } from 'effect/ui/html/testing'
import { Locator, Story } from 'effect/ui/testing'
import type { OverviewView } from '#domain/Overview'
import type { QuantityItem } from '#domain/Quantities'
import type { RevisionChanges } from '#domain/QuantityChanges'
import { ScrollToAnchor } from '../ScrollToAnchor.ts'
import { QuantitiesEvent, QuantitiesMessage, QuantitiesPanelNoDeps, RegenerateQuantities } from './QuantitiesPanel.ts'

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

const pipeItem = (id: number, text: string, quantity: number, page = 95): QuantityItem => ({
  id,
  documentId: 'doc-101',
  filename: MARK,
  code: 'PBB.421',
  heading: 'Ledning av betongrör',
  text,
  unit: 'm',
  quantity,
  page,
})

const missing = { status: 'missing' as const, error: null, dropped: 0, facts: null }

const overview: OverviewView = {
  jobId: 'job-1',
  project: missing,
  timeline: missing,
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
          items: [pipeItem(1, 'D150BTG', 680), pipeItem(2, 'D225BTG', 50), pipeItem(3, 'Spolning', 1000, 105)],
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

const focus = { key: '10.1-P', seq: 1 }

describe('QuantitiesPanel', () => {
  it.effect("shows materials with totals added up from their items, under the document, and opens an item's page", () =>
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(QuantitiesPanelNoDeps, { focus })
      s.expectMount(ScrollToAnchor(focus))
        .loaded('overview', overview)
        .expect(Locator.className('document-name'))
        .toHaveText('10.1 · Mark och VA')
        .expect(Locator.attr('data-anchor', '10.1-P'))
        .toExist()
        .expect(Locator.className('material-total'))
        .toHaveText('730 m')
        .expect(Locator.text('Other items (1)'))
        .toExist()
        .click(Locator.inside(Locator.className('other-items'), HtmlLocator.role('button', { name: /at page 105/ })))
        .emitted(QuantitiesEvent.OpenedSource({ source: { documentId: 'doc-101', filename: MARK, page: 105 } }))
    }),
  )

  it.effect('sums up what the revision changed and what to check, lists each change, and opens either revision', () =>
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(QuantitiesPanelNoDeps, { focus })
      s.expectMount(ScrollToAnchor(focus))
        .loaded('overview', overview)
        .expect(Locator.attr('data-anchor', 'changes-doc-101'))
        .toExist()
        .expect(Locator.className('revision-title'))
        .toHaveText('Rev. A (2025-05-13) changed 5 quantities in 3 codes: 3 changed, 1 added, 1 removed')
        .expect(Locator.className('revision-issues'))
        .toHaveText('To check: 1 code changed without a revision mark; 1 line without a unit')
        .expect(Locator.text('Total unchanged'))
        .toHaveCount(2)
        .expect(Locator.text('0 → 2\u00a0000 m³'))
        .toExist()
        .expect(Locator.text('No unit in the document; m³ as in the previous revision.'))
        .toExist()
        .expect(Locator.text('Not marked as changed in rev. A: nothing in this code carries the mark.'))
        .toExist()
        .click(Locator.inside(Locator.className('removed'), HtmlLocator.role('button', { name: /at page 46/ })))
        .emitted(QuantitiesEvent.OpenedSource({ source: { documentId: 'doc-101-old', filename: OLD_MARK, page: 46 } }))
    }),
  )

  it.effect('regenerates only the quantities and shows why a request failed', () =>
    Effect.gen(function* () {
      const s = yield* Story.make(QuantitiesPanelNoDeps, { focus })
      s.loaded('overview', overview)
        .send(QuantitiesMessage.ClickedRegenerate())
        .expectExact(RegenerateQuantities.make({}))
        .resolve(RegenerateQuantities, QuantitiesMessage.FailedRegenerate({ reason: 'No documents' }))
      assert.deepStrictEqual(s.model, { requesting: false, error: 'No documents' })
    }),
  )
})
