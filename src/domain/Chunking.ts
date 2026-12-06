import { Schema } from 'effect'

export const PageText = Schema.Struct({
  page: Schema.Number,
  text: Schema.String,
})
export type PageText = typeof PageText.Type

export const Chunk = Schema.Struct({
  page: Schema.Number,
  ordinal: Schema.Number,
  text: Schema.String,
})
export type Chunk = typeof Chunk.Type

export interface ChunkOptions {
  readonly maxChars: number
  readonly overlapChars: number
}

export const defaultChunkOptions: ChunkOptions = { maxChars: 1800, overlapChars: 200 }

export const normalizeText = (text: string): string =>
  text
    .replace(/\r\n?/g, '\n')
    .replace(/[ \t\f\v ]+/g, ' ')
    .replace(/ *\n */g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()

const cutPosition = (window: string, max: number): number => {
  const sentenceEnd = Math.max(window.lastIndexOf('. '), window.lastIndexOf('.\n'), window.lastIndexOf('\n'))
  if (sentenceEnd > max / 2) return sentenceEnd + 1
  const wordEnd = window.lastIndexOf(' ')
  return wordEnd > max / 2 ? wordEnd : max
}

const splitLong = (text: string, max: number): Array<string> => {
  const pieces: Array<string> = []
  let rest = text
  while (rest.length > max) {
    const cut = cutPosition(rest.slice(0, max), max)
    pieces.push(rest.slice(0, cut).trim())
    rest = rest.slice(cut).trim()
  }
  if (rest.length > 0) pieces.push(rest)
  return pieces
}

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

export const chunkPages = (
  pages: ReadonlyArray<PageText>,
  options: ChunkOptions = defaultChunkOptions,
): Array<Chunk> => {
  const pageChunks = pages.flatMap(({ page, text }) => chunkPage(text, options).map((chunk) => ({ page, text: chunk })))
  return pageChunks.map(({ page, text }, ordinal) => ({ page, ordinal, text }))
}
