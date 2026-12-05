/**
 * Choose the FFU's PDFs, upload them to Convex storage and start a server-side
 * ingest job. Processing (extraction, chunking, embeddings) runs on the server,
 * so it survives a closed tab; the panel only watches its progress.
 */
import { Effect, Schema } from 'effect'
import { HttpClient, HttpClientRequest, HttpClientResponse } from 'effect/http'
import { AsyncResult } from 'effect/reactivity'
import { Command, Component, UiSchema } from 'effect/ui'
import { Html, HtmlFiles } from 'effect/ui/html'
import type { IngestProgress } from '#domain/Document'
import { type AppError, describeAppError, InternalError } from '#domain/Errors'
import { api } from '../../../../convex/_generated/api.js'
import type { Id } from '../../../../convex/_generated/dataModel.js'
import { Convex } from '../../backend/Convex.ts'
import { describeFailure } from '../../kit/describeFailure.ts'
import { LiveIngestProgress } from '../../queries/LiveIngestProgress.ts'

// A File is not plain data: it travels in messages and Command args, never in the Model.
const Files = Schema.Array(Schema.instanceOf(File))

export const IngestPanelMessage = UiSchema.TaggedEnum({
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
  success: IngestPanelMessage,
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
          Effect.as(IngestPanelMessage.SucceededUpload()),
          Effect.catch((error) => Effect.succeed(IngestPanelMessage.FailedUpload({ reason: describeAppError(error) }))),
        )
    }),
  )
}

const statusLine = (progress: IngestProgress | null): string => {
  if (progress === null) return 'No FFU processed yet. Choose its PDF files to start.'
  const done = progress.files.filter((f) => f.status === 'done').length
  const failed = progress.files.filter((f) => f.status === 'failed').length
  const finished = done + failed
  return finished < progress.total
    ? `Processing… ${finished} of ${progress.total} files`
    : `${done} of ${progress.total} files processed${failed > 0 ? `, ${failed} failed` : ''}`
}

export const IngestPanelNoDeps = Html.component({
  name: 'IngestPanel',
  model: Schema.Struct({ uploadError: Schema.NullOr(Schema.String) }),
  message: IngestPanelMessage,
  queries: {
    progress: { query: LiveIngestProgress, args: () => ({}) },
  },
}).make({
  init: () => ({ uploadError: null }),
  update: {
    ChoseFiles: ($, { files }) => {
      const pdfs = files.filter(isPdf)
      return pdfs.length === 0 ? $.model : $.evolve({ uploadError: null }).run(UploadFfu.make({ files: pdfs }))
    },
    SucceededUpload: ($) => $.model,
    FailedUpload: ($, { reason }) => $.evolve({ uploadError: reason }),
  },
  view: (h, model) => {
    const uploading = h.isRunning(UploadFfu)
    const hasDocuments = AsyncResult.match(h.queries.progress, {
      onInitial: () => false,
      onFailure: () => false,
      onSuccess: ({ value }) => value !== null && value.total > 0,
    })
    const failures = AsyncResult.match(h.queries.progress, {
      onInitial: () => [],
      onFailure: () => [],
      onSuccess: ({ value }) => value?.files.filter((f) => f.status === 'failed') ?? [],
    })
    return h.section.class('panel', 'ingest').children(
      h.label.class('button', uploading ? 'disabled' : 'enabled').children(
        uploading ? 'Uploading…' : hasDocuments ? 'New project' : 'Choose FFU PDFs',
        h.input
          .attrs({ type: 'file', accept: '.pdf,application/pdf' })
          .prop('multiple', true)
          .class('visually-hidden')
          .disabled(uploading)
          .value('')
          .on('change', ({ files }) => IngestPanelMessage.ChoseFiles({ files })),
      ),
      h.p
        .class('status')
        .attr('role', 'status')
        .children(
          AsyncResult.match(h.queries.progress, {
            onInitial: () => 'Connecting…',
            onFailure: ({ cause }) => `Could not load progress: ${describeFailure(cause)}`,
            onSuccess: ({ value }) => statusLine(value),
          }),
        ),
      hasDocuments &&
        !uploading &&
        h.p.class('hint').children('Opening a new project replaces all current documents and conversations.'),
      AsyncResult.match(h.queries.progress, {
        onInitial: () => null,
        onFailure: () => null,
        onSuccess: ({ value }) => {
          if (value === null || value.total === 0) return null
          const finished = value.files.filter((f) => f.status === 'done' || f.status === 'failed').length
          return finished < value.total
            ? h.progress
                .class('bar')
                .attrs({ value: `${finished}`, max: `${value.total}` })
                .attr('aria-label', 'Processing progress')
            : null
        },
      }),
      model.uploadError !== null && h.p.class('error').attr('role', 'alert').children(model.uploadError),
      failures.length > 0 &&
        h.ul
          .class('error')
          .attr('role', 'alert')
          .children(...failures.map((f) => h.li.key(f.filename).children(`${f.filename}: ${f.error ?? 'failed'}`))),
    )
  },
})

export const IngestPanel = IngestPanelNoDeps.pipe(Component.provide([UploadFfu.layer, LiveIngestProgress.layer]))
