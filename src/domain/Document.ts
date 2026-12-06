import { Schema } from 'effect'
import { DocumentKind, IsoDate } from './FfuDocument.ts'

export const DocumentSummary = Schema.Struct({
  id: Schema.String,
  filename: Schema.String,
  kind: DocumentKind,
  code: Schema.NullOr(Schema.String),
  title: Schema.String,
  revisedOn: Schema.NullOr(IsoDate),
  pageCount: Schema.Number,
  isLatest: Schema.Boolean,
})
export type DocumentSummary = typeof DocumentSummary.Type

export const IngestFileStatus = Schema.Literals(['queued', 'processing', 'done', 'failed'])
export type IngestFileStatus = typeof IngestFileStatus.Type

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

export interface DocumentGroup {
  readonly key: string
  readonly label: string
  readonly documents: ReadonlyArray<DocumentSummary>
}

const byCode = (a: string, b: string) => a.localeCompare(b, 'sv', { numeric: true })
const newestFirst = (a: DocumentSummary, b: DocumentSummary) =>
  Number(b.isLatest) - Number(a.isLatest) || (b.revisedOn ?? '').localeCompare(a.revisedOn ?? '')

export const groupDocuments = (documents: ReadonlyArray<DocumentSummary>): Array<DocumentGroup> => {
  const memos = documents.filter((d) => d.kind === 'changeMemo')
  const others = documents.filter((d) => d.kind === 'other' || (d.kind === 'section' && d.code === null))
  const sections = new Map<string, Array<DocumentSummary>>()
  for (const doc of documents) {
    if (doc.kind !== 'section' || doc.code === null) continue
    sections.set(doc.code, [...(sections.get(doc.code) ?? []), doc])
  }
  return [
    ...(memos.length === 0
      ? []
      : [
          {
            key: 'change-memos',
            label: 'Ändrings-PM',
            documents: [...memos].sort((a, b) => byCode(a.code ?? a.filename, b.code ?? b.filename)),
          },
        ]),
    ...[...sections.entries()]
      .sort(([a], [b]) => byCode(a, b))
      .map(([code, docs]) => ({
        key: `section-${code}`,
        label: `${code} ${docs[0]?.title ?? ''}`.trim(),
        documents: [...docs].sort(newestFirst),
      })),
    ...(others.length === 0
      ? []
      : [{ key: 'other', label: 'Övrigt', documents: [...others].sort((a, b) => byCode(a.filename, b.filename)) }]),
  ]
}
