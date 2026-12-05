import { assert, describe, it } from '@effect/vitest'
import { Effect } from 'effect'
import { HtmlLocator, HtmlScene } from 'effect/ui/html/testing'
import { Locator, Story } from 'effect/ui/testing'
import { NewProjectMessage, NewProjectNoDeps, UploadFfu } from './NewProject.ts'

const af = new File(['%PDF'], 'AF 09.1 Administrativa föreskrifter.pdf', { type: 'application/pdf' })
const notes = new File(['x'], 'anteckningar.txt', { type: 'text/plain' })

const twoDocuments = {
  jobId: 'job-1',
  total: 2,
  files: [
    { filename: 'a.pdf', status: 'done' as const, error: null },
    { filename: 'b.pdf', status: 'done' as const, error: null },
  ],
}

describe('NewProject', () => {
  it.effect('uploads only the chosen PDFs and closes once they are up', () =>
    Effect.gen(function* () {
      const s = yield* Story.make(NewProjectNoDeps, {})
      s.loaded('progress', twoDocuments)
        .send(NewProjectMessage.RequestedOpenNewProject())
        .send(NewProjectMessage.ChoseFiles({ files: [af, notes] }))
        .expectExact(UploadFfu.make({ files: [af] }))
      assert.isTrue(s.model.uploading)

      // The upload finishes in the dialog: a stray click outside does not close it.
      s.send(NewProjectMessage.RequestedCloseNewProject({ reason: 'outside-press' }))
      assert.isTrue(s.model.open)

      s.resolve(UploadFfu, NewProjectMessage.SucceededUpload())
      assert.deepStrictEqual(s.model, { open: false, uploading: false, uploadError: null })
    }),
  )

  it.effect('ignores a choice without PDFs', () =>
    Effect.gen(function* () {
      const s = yield* Story.make(NewProjectNoDeps, {})
      s.loaded('progress', null)
        .send(NewProjectMessage.RequestedOpenNewProject())
        .send(NewProjectMessage.ChoseFiles({ files: [notes] }))
      assert.lengthOf(s.pending, 0)
    }),
  )

  it.effect('keeps the dialog open with the error after a failed upload, and clears it on the next try', () =>
    Effect.gen(function* () {
      const s = yield* Story.make(NewProjectNoDeps, {})
      s.loaded('progress', null)
        .send(NewProjectMessage.RequestedOpenNewProject())
        .send(NewProjectMessage.ChoseFiles({ files: [af] }))
        .resolve(UploadFfu, NewProjectMessage.FailedUpload({ reason: 'offline' }))
      assert.deepStrictEqual(s.model, { open: true, uploading: false, uploadError: 'offline' })
      s.send(NewProjectMessage.ChoseFiles({ files: [af] })).expectExact(UploadFfu.make({ files: [af] }))
      assert.isNull(s.model.uploadError)
      s.resolve(UploadFfu, NewProjectMessage.SucceededUpload())
    }),
  )
})

describe('NewProject view', () => {
  it.effect('warns what a new project removes before the files are chosen', () =>
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(NewProjectNoDeps, {})
      // The headless Dialog opens on its trigger (covered by the stories); start from open.
      s.loaded('progress', twoDocuments)
        .given((model) => ({ ...model, open: true }))
        .expect(HtmlLocator.role('dialog'))
        .toHaveText(/Start a new project\?.*The current 2 documents and all conversations will be removed/)
        .expect(Locator.text('Replace with new PDFs…'))
        .toExist()
    }),
  )

  it.effect('asks for the first FFU without a warning', () =>
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(NewProjectNoDeps, {})
      s.loaded('progress', null)
        .given((model) => ({ ...model, open: true }))
        .expect(HtmlLocator.role('dialog'))
        .toHaveText(/Open an FFU/)
        .expect(Locator.text('Choose PDFs…'))
        .toExist()
    }),
  )
})
