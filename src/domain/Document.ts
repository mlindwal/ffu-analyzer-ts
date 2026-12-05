import { Schema } from 'effect'
import { DocumentKind, IsoDate } from './FfuDocument.ts'

/** A processed FFU document as the browser and the model see it. `id` is the Convex document id. */
export const DocumentSummary = Schema.Struct({
  id: Schema.String,
  filename: Schema.String,
  kind: DocumentKind,
  code: Schema.NullOr(Schema.String),
  title: Schema.String,
  revisedOn: Schema.NullOr(IsoDate),
  pageCount: Schema.Number,
  /** False when a newer revision of the same document exists. */
  isLatest: Schema.Boolean,
})
export type DocumentSummary = typeof DocumentSummary.Type

export const IngestFileStatus = Schema.Literals(['queued', 'processing', 'done', 'failed'])
export type IngestFileStatus = typeof IngestFileStatus.Type

/** Live progress of the current ingest job, as shown in the UI. */
export const IngestProgress = Schema.Struct({
  jobId: Schema.String,
  total: Schema.Number,
  files: Schema.Array(
    Schema.Struct({
      filename: Schema.String,
      status: IngestFileStatus,
      error: Schema.NullOr(Schema.String),
    }),
  ),
})
export type IngestProgress = typeof IngestProgress.Type
