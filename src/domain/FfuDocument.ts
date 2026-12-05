/**
 * What an FFU file *is*, derived from its filename alone.
 *
 * FFU packages ship several revisions of the same document ("10.1 … .pdf" and
 * "10.1 … rev. 2025-05-13.pdf") plus change memos ("KFU 1 Ändrings PM …").
 * Answers must come from the latest revision, so revision identity is a domain
 * concept rather than a UI detail.
 *
 * Pure module: no I/O, no Convex, no DOM. Values are plain, Convex-serializable
 * structs (null rather than undefined).
 */
import { Array as Arr, Option, Order, Record, Schema } from 'effect'

/** Section number from the FFU index, e.g. "09.1", "13.22". */
export const SectionCode = Schema.String.pipe(
  Schema.check(Schema.isPattern(/^\d{1,2}(?:\.\d{1,2})*$/)),
  Schema.brand('SectionCode'),
)
export type SectionCode = typeof SectionCode.Type

/** Calendar date as written in FFU filenames: YYYY-MM-DD. Sorts lexicographically. */
export const IsoDate = Schema.String.pipe(
  Schema.check(Schema.isPattern(/^\d{4}-\d{2}-\d{2}$/)),
  Schema.brand('IsoDate'),
)
export type IsoDate = typeof IsoDate.Type

export const DocumentKind = Schema.Literals(['section', 'changeMemo', 'other'])
export type DocumentKind = typeof DocumentKind.Type

export const FfuDocumentRef = Schema.Struct({
  filename: Schema.String,
  kind: DocumentKind,
  /** Section number for `section` documents, the memo number ("KFU 2") for `changeMemo`. */
  code: Schema.NullOr(Schema.String),
  title: Schema.String,
  /** Date of this revision, or null for the original issue. */
  revisedOn: Schema.NullOr(IsoDate),
})
export type FfuDocumentRef = typeof FfuDocumentRef.Type

const decodeSectionCode = Schema.decodeUnknownOption(SectionCode)
const decodeIsoDate = Schema.decodeUnknownOption(IsoDate)

const EXTENSION = /\.[A-Za-z0-9]{1,5}$/
const REVISION_SUFFIX = /\s+rev\.?\s*(\d{4}-\d{2}-\d{2})\s*$/i
const CHANGE_MEMO = /^KFU\s+(\d+)\s*(.*?)(?:\s+(\d{4}-\d{2}-\d{2}))?$/i
const SECTION = /^(\d{1,2}(?:\.\d{1,2})*)\s+(?:-\s+)?(.+)$/

const toDate = (raw: string | undefined): IsoDate | null => Option.getOrNull(decodeIsoDate(raw))

/**
 * Parse an FFU filename. Total: every filename yields a ref, unknown shapes become `other`.
 * The name is normalized to NFC: macOS hands out decomposed names ("a" + "¨"), which would
 * otherwise never compare equal to the same name typed or produced elsewhere.
 */
export const parseFilename = (rawFilename: string): FfuDocumentRef => {
  const filename = rawFilename.normalize('NFC')
  const stem = filename.replace(EXTENSION, '').trim()

  const memo = CHANGE_MEMO.exec(stem)
  if (memo) {
    const [, number, title, date] = memo
    return {
      filename,
      kind: 'changeMemo',
      code: `KFU ${number}`,
      title: title || 'Ändrings-PM',
      revisedOn: toDate(date),
    }
  }

  const revision = REVISION_SUFFIX.exec(stem)
  const base = revision ? stem.slice(0, revision.index) : stem
  const revisedOn = toDate(revision?.[1])

  const section = SECTION.exec(base)
  const code = section ? Option.getOrNull(decodeSectionCode(section[1])) : null
  if (section && code !== null) {
    return { filename, kind: 'section', code, title: section[2] ?? base, revisedOn }
  }
  return { filename, kind: 'other', code: null, title: base || filename, revisedOn }
}

/** Documents with the same key are revisions of one another. */
export const revisionKey = (ref: FfuDocumentRef): string =>
  ref.kind === 'section' && ref.code !== null ? `section:${ref.code}` : `${ref.kind}:${ref.code ?? ref.title}`

/** Original issue (null) first, then by revision date. */
export const RevisionOrder: Order.Order<FfuDocumentRef> = Order.mapInput(
  Order.String,
  (ref: FfuDocumentRef) => ref.revisedOn ?? '',
)

/** The newest revision of every document; superseded revisions are dropped. */
export const latestRevisions = (refs: ReadonlyArray<FfuDocumentRef>): Array<FfuDocumentRef> =>
  Record.values(Arr.groupBy(refs, revisionKey)).map(Arr.max(RevisionOrder))
