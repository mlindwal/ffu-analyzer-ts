/**
 * The header's New project button: a dialog to choose an FFU's PDFs, which
 * uploads them to Convex storage and starts a server-side ingest job.
 * Processing (extraction, chunking, embeddings) runs on the server, so it
 * survives a closed tab; `IngestStatus` in the sidebar follows it.
 *
 * A new project replaces the current documents and conversations, so the
 * dialog says so before the file picker opens. (Chosen files cannot wait in
 * the Model for a confirmation: a File is not plain data.)
 */
import { Effect, Schema } from 'effect'
import { HttpClient, HttpClientRequest, HttpClientResponse } from 'effect/http'
import { AsyncResult } from 'effect/reactivity'
import { Command, Component, UiSchema } from 'effect/ui'
import { Html, HtmlFiles } from 'effect/ui/html'
import { Button, Dialog, DialogDismissReason } from 'effect/ui/kit'
import { type AppError, describeAppError, InternalError } from '#domain/Errors'
import { api } from '../../../../convex/_generated/api.js'
import type { Id } from '../../../../convex/_generated/dataModel.js'
import { Convex } from '../../backend/Convex.ts'
import { LiveIngestProgress } from '../../queries/LiveIngestProgress.ts'

// A File is not plain data: it travels in messages and Command args, never in the Model.
const Files = Schema.Array(Schema.instanceOf(File))

export const NewProjectMessage = UiSchema.TaggedEnum({
  RequestedOpenNewProject: {},
  RequestedCloseNewProject: { reason: DialogDismissReason },
  ChoseFiles: { files: Files },
  SucceededUpload: {},
  FailedUpload: { reason: Schema.String },
})

const UPLOAD_CONCURRENCY = 6

const UploadResponse = Schema.Struct({ storageId: Schema.String })

const isPdf = (file: File) => file.name.toLowerCase().endsWith('.pdf')

/** Uploads every file, then starts one ingest job for all of them (replacing the current documents). */
export class UploadFfu extends Command.Service<UploadFfu>()('ffu-analyzer-ts/web/ingest/components/UploadFfu', {
  args: { files: Files },
  success: NewProjectMessage,
  mode: 'queue',
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const convex = yield* Convex
      const http = HttpClient.filterStatusOk(yield* HttpClient.HttpClient)

      const upload = Effect.fn('UploadFfu.upload')(function* (file: File) {
        const failed = (error: { readonly message: string }): AppError =>
          new InternalError({ message: `Uploading ${file.name} failed: ${error.message}` })
        const bytes = yield* HtmlFiles.readAsBytes(file).pipe(Effect.mapError(failed))
        const uploadUrl = yield* convex.mutation(api.documents.generateUploadUrl, {})
        const { storageId } = yield* http
          .execute(HttpClientRequest.post(uploadUrl).pipe(HttpClientRequest.bodyUint8Array(bytes, 'application/pdf')))
          .pipe(Effect.flatMap(HttpClientResponse.schemaBodyJson(UploadResponse)), Effect.mapError(failed))
        // Convex upload URLs answer with a storage id; `ingestJobs.start` validates it with v.id('_storage').
        return { filename: file.name, upload: storageId as Id<'_storage'> }
      })

      return ({ files }) =>
        Effect.forEach(files, upload, { concurrency: UPLOAD_CONCURRENCY }).pipe(
          Effect.flatMap((uploads) => convex.mutation(api.ingestJobs.start, { files: uploads })),
          Effect.as(NewProjectMessage.SucceededUpload()),
          Effect.catch((error) => Effect.succeed(NewProjectMessage.FailedUpload({ reason: describeAppError(error) }))),
        )
    }),
  )
}

export const NewProjectNoDeps = Html.component({
  name: 'NewProject',
  model: Schema.Struct({
    open: Schema.Boolean,
    uploading: Schema.Boolean,
    uploadError: Schema.NullOr(Schema.String),
  }),
  message: NewProjectMessage,
  queries: {
    progress: { query: LiveIngestProgress, args: () => ({}) },
  },
}).make({
  init: () => ({ open: false, uploading: false, uploadError: null }),
  update: {
    RequestedOpenNewProject: ($) => $.evolve({ open: true, uploadError: null }),
    // Uploads finish in the dialog, so it stays until they are done.
    RequestedCloseNewProject: ($) => ($.model.uploading ? $.model : $.evolve({ open: false })),
    ChoseFiles: ($, { files }) => {
      const pdfs = files.filter(isPdf)
      return pdfs.length === 0 || $.model.uploading
        ? $.model
        : $.evolve({ uploading: true, uploadError: null }).run(UploadFfu.make({ files: pdfs }))
    },
    SucceededUpload: ($) => $.evolve({ open: false, uploading: false }),
    FailedUpload: ($, { reason }) => $.evolve({ uploading: false, uploadError: reason }),
  },
  view: (h, model) => {
    const { uploading } = model
    const documentCount = AsyncResult.match(h.queries.progress, {
      onInitial: () => 0,
      onFailure: () => 0,
      onSuccess: ({ value }) => value?.files.filter((f) => f.status === 'done').length ?? 0,
    })
    return Dialog(h, {
      props: { open: model.open },
      onEmit: {
        RequestedOpen: () => NewProjectMessage.RequestedOpenNewProject(),
        RequestedClose: ({ reason }) => NewProjectMessage.RequestedCloseNewProject({ reason }),
        Settled: () => undefined,
      },
      view: (dialog) =>
        h.div.class('new-project').children(
          dialog.trigger(h.button.class('secondary', 'new-project-trigger')).children('New project'),
          dialog.portal(h.div)?.children(
            dialog.backdrop(h.div.class('dialog-backdrop')),
            dialog.viewport(h.div.class('dialog-viewport')).children(
              dialog.popup(h.div.class('dialog')).children(
                dialog.title(h.h2).children(documentCount > 0 ? 'Start a new project?' : 'Open an FFU'),
                dialog
                  .description(h.p)
                  .children(
                    documentCount > 0
                      ? `Choose the PDF files of another tender package. The current ${documentCount} documents and all conversations will be removed.`
                      : 'Choose the PDF files of a tender package (FFU). They are processed on the server; the sidebar shows the progress.',
                  ),
                model.uploadError !== null && h.p.class('error').attr('role', 'alert').children(model.uploadError),
                h.div.class('dialog-actions').children(
                  Button(h, {
                    element: dialog.close(h.button.class('secondary')),
                    props: { disabled: uploading },
                  }).children('Cancel'),
                  h.label.class('button', uploading ? 'disabled' : 'enabled').children(
                    uploading ? 'Uploading…' : documentCount > 0 ? 'Replace with new PDFs…' : 'Choose PDFs…',
                    h.input
                      .attrs({ type: 'file', accept: '.pdf,application/pdf' })
                      .prop('multiple', true)
                      .class('visually-hidden')
                      .disabled(uploading)
                      .value('')
                      .on('change', ({ files }) => NewProjectMessage.ChoseFiles({ files })),
                  ),
                ),
              ),
            ),
          ),
        ),
    })
  },
})

export const NewProject = NewProjectNoDeps.pipe(Component.provide([UploadFfu.layer, LiveIngestProgress.layer]))
