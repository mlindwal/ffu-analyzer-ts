import { Schema } from 'effect'
import { entryNumber, type GroupTitle, groupHeading, groupNumber } from './DocumentListing.ts'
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

export interface DocumentEntry {
  readonly key: string
  readonly name: string
  readonly revisions: ReadonlyArray<DocumentSummary>
}

export interface DocumentGroup {
  readonly key: string
  readonly label: string
  readonly entries: ReadonlyArray<DocumentEntry>
}

const byCode = (a: string, b: string) => a.localeCompare(b, 'sv', { numeric: true })
const newestFirst = (a: DocumentSummary, b: DocumentSummary) =>
  Number(b.isLatest) - Number(a.isLatest) || (b.revisedOn ?? '').localeCompare(a.revisedOn ?? '')

const single = (doc: DocumentSummary, name: string): DocumentEntry => ({ key: doc.id, name, revisions: [doc] })

const sectionEntries = (documents: ReadonlyArray<DocumentSummary>): Array<DocumentEntry> => {
  const byFullCode = new Map<string, Array<DocumentSummary>>()
  for (const doc of documents) byFullCode.set(doc.code ?? '', [...(byFullCode.get(doc.code ?? '') ?? []), doc])
  return [...byFullCode.entries()]
    .sort(([a], [b]) => byCode(a, b))
    .flatMap(([code, docs]) => {
      const revisions = [...docs].sort(newestFirst)
      const [latest] = revisions
      if (latest === undefined) return []
      const number = entryNumber(code)
      return [{ key: `code-${code}`, name: number === null ? latest.title : `${number}. ${latest.title}`, revisions }]
    })
}

export const groupDocuments = (
  documents: ReadonlyArray<DocumentSummary>,
  titles: ReadonlyArray<GroupTitle> = [],
): Array<DocumentGroup> => {
  const memos = documents.filter((d) => d.kind === 'changeMemo')
  const sections = new Map<number, Array<DocumentSummary>>()
  const others: Array<DocumentSummary> = []
  for (const doc of documents) {
    if (doc.kind === 'changeMemo') continue
    const number = doc.kind === 'section' && doc.code !== null ? groupNumber(doc.code) : null
    if (number === null) others.push(doc)
    else sections.set(number, [...(sections.get(number) ?? []), doc])
  }
  return [
    ...(memos.length === 0
      ? []
      : [
          {
            key: 'change-memos',
            label: 'Ändrings-PM',
            entries: [...memos]
              .sort((a, b) => byCode(a.code ?? a.filename, b.code ?? b.filename))
              .map((doc) => single(doc, doc.code ?? doc.title)),
          },
        ]),
    ...[...sections.entries()]
      .sort(([a], [b]) => a - b)
      .map(([number, docs]) => ({
        key: `group-${number}`,
        label: groupHeading(number, titles),
        entries: sectionEntries(docs),
      })),
    ...(others.length === 0
      ? []
      : [
          {
            key: 'other',
            label: 'Övrigt',
            entries: [...others].sort((a, b) => byCode(a.filename, b.filename)).map((doc) => single(doc, doc.title)),
          },
        ]),
  ]
}
