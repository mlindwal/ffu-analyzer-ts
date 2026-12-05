/**
 * Splitting extracted document text into retrieval chunks.
 *
 * Chunks never cross a page boundary, so every chunk (and every citation built
 * from it) points at exactly one page. Within a page, text is packed by
 * paragraph up to `maxChars`; a paragraph longer than that is split at
 * sentence or word boundaries. Consecutive chunks of a page share up to
 * `overlapChars` of text so a sentence cut at a boundary is still findable.
 *
 * Pure module.
 */
import { Schema } from 'effect'

export const PageText = Schema.Struct({
  /** 1-based page number. */
  page: Schema.Number,
  text: Schema.String,
})
export type PageText = typeof PageText.Type

export const Chunk = Schema.Struct({
  page: Schema.Number,
  /** Position of the chunk within its document, 0-based. */
  ordinal: Schema.Number,
  text: Schema.String,
})
export type Chunk = typeof Chunk.Type

export interface ChunkOptions {
  readonly maxChars: number
  readonly overlapChars: number
}

export const defaultChunkOptions: ChunkOptions = { maxChars: 1800, overlapChars: 200 }

/** Collapse PDF extraction noise: runs of spaces, trailing spaces, 3+ blank lines. */
export const normalizeText = (text: string): string =>
  text
    .replace(/\r\n?/g, '\n')
    .replace(/[ \t\f\v ]+/g, ' ')
    .replace(/ *\n */g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()

/** Split `text` into pieces of at most `max` chars, preferring sentence, then word boundaries. */
const splitLong = (text: string, max: number): Array<string> => {
  const pieces: Array<string> = []
  let rest = text
  while (rest.length > max) {
    const window = rest.slice(0, max)
    const sentenceEnd = Math.max(window.lastIndexOf('. '), window.lastIndexOf('.\n'), window.lastIndexOf('\n'))
    const wordEnd = window.lastIndexOf(' ')
    const cut = sentenceEnd > max / 2 ? sentenceEnd + 1 : wordEnd > max / 2 ? wordEnd : max
    pieces.push(rest.slice(0, cut).trim())
    rest = rest.slice(cut).trim()
  }
  if (rest.length > 0) pieces.push(rest)
  return pieces
}

/** The last `overlap` chars of `text`, starting at a word boundary. */
const tail = (text: string, overlap: number): string => {
  if (overlap <= 0 || text.length <= overlap) return overlap <= 0 ? '' : text
  const slice = text.slice(-overlap)
  const space = slice.indexOf(' ')
  return space === -1 ? slice : slice.slice(space + 1)
}

const chunkPage = (text: string, { maxChars, overlapChars }: ChunkOptions): Array<string> => {
  const units = normalizeText(text)
    .split(/\n\n+/)
    .flatMap((paragraph) => splitLong(paragraph, maxChars - overlapChars))
    .filter((unit) => unit.length > 0)

  const chunks: Array<string> = []
  let current = ''
  for (const unit of units) {
    if (current === '') {
      current = unit
    } else if (current.length + 2 + unit.length <= maxChars) {
      current = `${current}\n\n${unit}`
    } else {
      chunks.push(current)
      const overlap = tail(current, overlapChars)
      current = overlap === '' || overlap.length + 2 + unit.length > maxChars ? unit : `${overlap}\n\n${unit}`
    }
  }
  if (current !== '') chunks.push(current)
  return chunks
}

/** Chunk a document's pages. Empty pages (e.g. drawings without a text layer) yield no chunks. */
export const chunkPages = (
  pages: ReadonlyArray<PageText>,
  options: ChunkOptions = defaultChunkOptions,
): Array<Chunk> => {
  let ordinal = 0
  return pages.flatMap(({ page, text }) =>
    chunkPage(text, options).map((chunk) => ({ page, ordinal: ordinal++, text: chunk })),
  )
}
