import { Schema } from 'effect'
import type { DocumentSummary } from './Document.ts'
import type { FfuDocumentRef } from './FfuDocument.ts'

export const DocumentRole = Schema.Literals([
  'administrative',
  'quantities',
  'drawingList',
  'deviation',
  'changeMemo',
  'appendix',
  'other',
])
export type DocumentRole = typeof DocumentRole.Type

const ROLES_BY_TITLE: ReadonlyArray<readonly [RegExp, DocumentRole]> = [
  [/^AF\b|administrativa föreskrifter/i, 'administrative'],
  [/mängd(beskrivning|förteckning)/i, 'quantities'],
  [/ritningsförteckning/i, 'drawingList'],
  [/^avsteg\b/i, 'deviation'],
]

export const documentRole = (ref: Pick<FfuDocumentRef, 'kind' | 'code' | 'title'>): DocumentRole => {
  if (ref.kind === 'changeMemo') return 'changeMemo'
  const match = ROLES_BY_TITLE.find(([pattern]) => pattern.test(ref.title))
  if (match !== undefined) return match[1]
  return ref.code === null ? 'other' : 'appendix'
}

export const OverviewSection = Schema.Literals(['project', 'timeline', 'quantities'])
export type OverviewSection = typeof OverviewSection.Type

export interface SourcePages {
  readonly document: DocumentSummary
  readonly first: number
  readonly last: number
  readonly previous: DocumentSummary | null
}

const READ_IN_FULL: Record<OverviewSection, ReadonlyArray<DocumentRole>> = {
  project: ['administrative', 'changeMemo'],
  timeline: ['administrative', 'changeMemo'],
  quantities: ['quantities'],
}

const COMPARES_REVISIONS: Record<OverviewSection, boolean> = {
  project: false,
  timeline: false,
  quantities: true,
}

export const previousRevision = (
  document: DocumentSummary,
  documents: ReadonlyArray<DocumentSummary>,
): DocumentSummary | null =>
  documents
    .filter(
      (other) =>
        !other.isLatest &&
        other.pageCount > 0 &&
        other.code !== null &&
        other.code === document.code &&
        other.kind === document.kind,
    )
    .sort((a, b) => (b.revisedOn ?? '').localeCompare(a.revisedOn ?? ''))[0] ?? null

const FIRST_PAGE_OF_OTHERS: Record<OverviewSection, boolean> = {
  project: true,
  timeline: false,
  quantities: false,
}

export const sectionSources = (
  section: OverviewSection,
  documents: ReadonlyArray<DocumentSummary>,
): ReadonlyArray<SourcePages> =>
  documents
    .filter((document) => document.isLatest && document.pageCount > 0)
    .flatMap((document): Array<SourcePages> => {
      if (READ_IN_FULL[section].includes(documentRole(document))) {
        const previous = COMPARES_REVISIONS[section] ? previousRevision(document, documents) : null
        return [{ document, first: 1, last: document.pageCount, previous }]
      }
      return FIRST_PAGE_OF_OTHERS[section] ? [{ document, first: 1, last: 1, previous: null }] : []
    })
