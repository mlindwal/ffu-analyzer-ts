import { Effect, Schema } from 'effect'
import { HttpClient, HttpClientRequest, HttpClientResponse } from 'effect/http'
import { AsyncResult } from 'effect/reactivity'
import { Command, Component, UiSchema } from 'effect/ui'
import { Html } from 'effect/ui/html'
import { type AppError, describeAppError, InternalError } from '#domain/Errors'
import { api } from '../../../../convex/_generated/api.js'
import type { Id } from '../../../../convex/_generated/dataModel.js'
import { Convex } from '../../backend/Convex.ts'
import { LiveDocuments } from '../../queries/LiveDocuments.ts'

/** A PDF the app can fetch by URL, e.g. one bundled by Vite from `data/`. */
export const SourceFile = Schema.Struct({ filename: Schema.String, url: Schema.String })
export type SourceFile = typeof SourceFile.Type

export const FileFailure = Schema.Struct({ filename: Schema.String, reason: Schema.String })
export type FileFailure = typeof FileFailure.Type

export const IngestPanelMessage = UiSchema.TaggedEnum({
  ClickedProcess: {},
  SucceededProcessFfu: { processed: Schema.Number, failures: Schema.Array(FileFailure) },
  FailedProcessFfu: { reason: Schema.String },
})

const UPLOAD_CONCURRENCY = 8

const UploadResponse = Schema.Struct({ storageId: Schema.String })

/** Replaces all documents with the given files: clear, then upload and extract each (8 at a time). */
export class ProcessFfu extends Command.Service<ProcessFfu>()('ffu-analyzer-ts/web/ingest/components/ProcessFfu', {
  args: { files: Schema.Array(SourceFile) },
  success: IngestPanelMessage,
  mode: 'queue',
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const convex = yield* Convex
      const http = HttpClient.filterStatusOk(yield* HttpClient.HttpClient)

      const httpError = (error: { readonly message: string }): AppError => new InternalError({ message: error.message })

      const processFile = Effect.fn('ProcessFfu.processFile')(function* (file: SourceFile) {
        const bytes = yield* http.get(file.url).pipe(
          Effect.flatMap((response) => response.arrayBuffer),
          Effect.mapError(httpError),
        )
        const uploadUrl = yield* convex.mutation(api.documents.generateUploadUrl, {})
        const { storageId } = yield* http
          .execute(
            HttpClientRequest.post(uploadUrl).pipe(
              HttpClientRequest.bodyUint8Array(new Uint8Array(bytes), 'application/pdf'),
            ),
          )
          .pipe(Effect.flatMap(HttpClientResponse.schemaBodyJson(UploadResponse)), Effect.mapError(httpError))
        // Convex upload URLs answer with a storage id; the action validates it again with v.id('_storage').
        yield* convex.action(api.ingest.pdf, { filename: file.filename, storageId: storageId as Id<'_storage'> })
      })

      return ({ files }) =>
        Effect.gen(function* () {
          yield* convex.mutation(api.documents.clear, {})
          const failures = yield* Effect.forEach(
            files,
            (file) =>
              processFile(file).pipe(
                Effect.match({
                  onSuccess: () => [],
                  onFailure: (error): Array<FileFailure> => [
                    { filename: file.filename, reason: describeAppError(error) },
                  ],
                }),
              ),
            { concurrency: UPLOAD_CONCURRENCY },
          ).pipe(Effect.map((results) => results.flat()))
          return IngestPanelMessage.SucceededProcessFfu({ processed: files.length - failures.length, failures })
        }).pipe(
          Effect.catch((error) =>
            Effect.succeed(IngestPanelMessage.FailedProcessFfu({ reason: describeAppError(error) })),
          ),
        )
    }),
  )
}

export const IngestPanelNoDeps = Html.component({
  name: 'IngestPanel',
  props: Schema.Struct({ files: Schema.Array(SourceFile) }),
  model: Schema.Struct({
    outcome: Schema.NullOr(
      Schema.Union([
        Schema.Struct({ ok: Schema.Literal(true), processed: Schema.Number, failures: Schema.Array(FileFailure) }),
        Schema.Struct({ ok: Schema.Literal(false), reason: Schema.String }),
      ]),
    ),
  }),
  message: IngestPanelMessage,
  queries: {
    documents: { query: LiveDocuments, args: () => ({}) },
  },
}).make({
  init: () => ({ outcome: null }),
  update: {
    ClickedProcess: ($) => $.evolve({ outcome: null }).run(ProcessFfu.make({ files: $.props.files })),
    SucceededProcessFfu: ($, { processed, failures }) => $.evolve({ outcome: { ok: true, processed, failures } }),
    FailedProcessFfu: ($, { reason }) => $.evolve({ outcome: { ok: false, reason } }),
  },
  view: (h, model) => {
    const processing = h.isRunning(ProcessFfu)
    const total = h.props.files.length
    const count = AsyncResult.match(h.queries.documents, {
      onInitial: () => null,
      onFailure: () => null,
      onSuccess: ({ value }) => value.length,
    })
    const outcome = model.outcome
    return h.section.class('panel', 'ingest').children(
      h.button
        .attr('type', 'button')
        .disabled(processing || total === 0)
        .on('click', IngestPanelMessage.ClickedProcess())
        .children(processing ? 'Processing…' : 'Process FFU'),
      h.p
        .class('status')
        .attr('role', 'status')
        .children(
          count === null
            ? 'Connecting…'
            : processing
              ? `Processed ${count} of ${total} files`
              : `${count} document(s) processed${total === 0 ? ' (no PDFs found in data/)' : ''}`,
        ),
      outcome !== null &&
        !outcome.ok &&
        h.p.class('error').attr('role', 'alert').children(`Processing failed: ${outcome.reason}`),
      outcome?.ok &&
        outcome.failures.length > 0 &&
        h.div
          .class('error')
          .attr('role', 'alert')
          .children(
            h.p.children(`${outcome.failures.length} of ${total} files failed:`),
            h.ul.children(...outcome.failures.map((f) => h.li.key(f.filename).children(`${f.filename}: ${f.reason}`))),
          ),
    )
  },
})

export const IngestPanel = IngestPanelNoDeps.pipe(Component.provide([ProcessFfu.layer, LiveDocuments.layer]))
