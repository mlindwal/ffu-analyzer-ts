import { assert, describe, it } from '@effect/vitest'
import { Effect } from 'effect'
import { Story } from 'effect/ui/testing'
import { IngestPanelMessage, IngestPanelNoDeps, UploadFfu } from './IngestPanel.ts'

const af = new File(['%PDF'], 'AF 09.1 Administrativa föreskrifter.pdf', { type: 'application/pdf' })
const notes = new File(['x'], 'anteckningar.txt', { type: 'text/plain' })

describe('IngestPanel', () => {
  it.effect('uploads only the chosen PDFs', () =>
    Effect.gen(function* () {
      const s = yield* Story.make(IngestPanelNoDeps, {})
      s.loaded('progress', null)
        .send(IngestPanelMessage.ChoseFiles({ files: [af, notes] }))
        .expectExact(UploadFfu.make({ files: [af] }))
        .resolve(UploadFfu, IngestPanelMessage.SucceededUpload())
    }),
  )

  it.effect('ignores a choice without PDFs', () =>
    Effect.gen(function* () {
      const s = yield* Story.make(IngestPanelNoDeps, {})
      s.loaded('progress', null).send(IngestPanelMessage.ChoseFiles({ files: [notes] }))
      assert.lengthOf(s.pending, 0)
    }),
  )

  it.effect('shows an upload failure and clears it on the next choice', () =>
    Effect.gen(function* () {
      const s = yield* Story.make(IngestPanelNoDeps, {})
      s.loaded('progress', null)
        .send(IngestPanelMessage.ChoseFiles({ files: [af] }))
        .resolve(UploadFfu, IngestPanelMessage.FailedUpload({ reason: 'offline' }))
      assert.strictEqual(s.model.uploadError, 'offline')
      s.send(IngestPanelMessage.ChoseFiles({ files: [af] })).expectExact(UploadFfu.make({ files: [af] }))
      assert.isNull(s.model.uploadError)
      s.resolve(UploadFfu, IngestPanelMessage.SucceededUpload())
    }),
  )
})
