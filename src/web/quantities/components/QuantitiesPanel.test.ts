import { assert, describe, it } from '@effect/vitest'
import { Effect } from 'effect'
import { HtmlLocator, HtmlScene } from 'effect/ui/html/testing'
import { Locator, Story } from 'effect/ui/testing'
import type { OverviewView } from '#domain/Overview'
import type { QuantityItem } from '#domain/Quantities'
import { ScrollToDiscipline } from '../ScrollToDiscipline.ts'
import { QuantitiesEvent, QuantitiesMessage, QuantitiesPanelNoDeps, RegenerateQuantities } from './QuantitiesPanel.ts'

const MARK = '10.1 - Ej prissatt mängdbeskrivning Mark och VA rev. 2025-05-13.pdf'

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
    },
  },
}

const focus = { key: '10.1-P', seq: 1 }

describe('QuantitiesPanel', () => {
  it.effect("shows materials with totals added up from their items, under the document, and opens an item's page", () =>
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(QuantitiesPanelNoDeps, { focus })
      s.expectMount(ScrollToDiscipline(focus))
        .loaded('overview', overview)
        .expect(Locator.className('document-name'))
        .toHaveText('10.1 · Mark och VA')
        .expect(Locator.attr('data-discipline', '10.1-P'))
        .toExist()
        .expect(Locator.className('material-total'))
        .toHaveText('730 m')
        .expect(Locator.text('Other items (1)'))
        .toExist()
        .click(Locator.inside(Locator.className('other-items'), HtmlLocator.role('button', { name: /at page 105/ })))
        .emitted(QuantitiesEvent.OpenedSource({ source: { documentId: 'doc-101', filename: MARK, page: 105 } }))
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
