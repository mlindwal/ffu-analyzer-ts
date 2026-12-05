import { assert, describe, it } from '@effect/vitest'
import { Effect } from 'effect'
import { Story } from 'effect/ui/testing'
import { IngestPanelMessage, IngestPanelNoDeps, ProcessFfu } from './IngestPanel.ts'

const files = [
  { filename: '09.1 AF Ekalunds Industriområde.pdf', url: '/data/af.pdf' },
  { filename: '13.3 PM Geoteknik.pdf', url: '/data/geo.pdf' },
]

describe('IngestPanel', () => {
  it.effect('processes the files it was given and reports per-file failures', () =>
    Effect.gen(function* () {
      const s = yield* Story.make(IngestPanelNoDeps, { files })
      s.loaded('documents', []).send(IngestPanelMessage.ClickedProcess()).expectExact(ProcessFfu)
      assert.deepStrictEqual(s.pending[0]?.command.args, { files })

      const failures = [{ filename: '13.3 PM Geoteknik.pdf', reason: 'Could not read 13.3 PM Geoteknik.pdf: bad xref' }]
      s.resolve(ProcessFfu, IngestPanelMessage.SucceededProcessFfu({ processed: 1, failures }))
      assert.deepStrictEqual(s.model.outcome, { ok: true, processed: 1, failures })
    }),
  )

  it.effect('clears the previous outcome when processing again', () =>
    Effect.gen(function* () {
      const s = yield* Story.make(IngestPanelNoDeps, { files })
      s.given((model) => ({ ...model, outcome: { ok: false, reason: 'offline' } }), { documents: [] })
        .send(IngestPanelMessage.ClickedProcess())
        .expectExact(ProcessFfu)
      assert.isNull(s.model.outcome)
      s.resolve(ProcessFfu, IngestPanelMessage.FailedProcessFfu({ reason: 'offline' }))
    }),
  )
})
