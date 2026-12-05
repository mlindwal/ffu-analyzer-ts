import { Schema } from 'effect'

/** A source the answer relies on: one page of one document, numbered as it appears in the text. */
export const Citation = Schema.Struct({
  n: Schema.Number,
  documentId: Schema.String,
  filename: Schema.String,
  page: Schema.Number,
})
export type Citation = typeof Citation.Type

export const CitedAnswer = Schema.Struct({
  /** Answer text with `[n]` markers referring to `citations`. */
  text: Schema.String,
  citations: Schema.Array(Citation),
})
export type CitedAnswer = typeof CitedAnswer.Type

/** How the model writes a source: `[[<document id>:<page>]]`, right after the claim. */
export const citationMarker = (documentId: string, page: number) => `[[${documentId}:${page}]]`

const MARKER = /\[\[([^\]\s:]+):(\d+)\]\]/g

export const pageKey = (documentId: string, page: number) => `${documentId}:${page}`

/**
 * Turns the model's `[[id:page]]` markers into numbered `[n]` references.
 *
 * Only pages the model actually saw in this conversation (`seen`, keyed by `pageKey`,
 * valued by filename) become citations; markers pointing anywhere else are removed
 * and counted in `dropped`, so an invented source never reaches the user.
 * The same page cited twice keeps one number.
 */
export const resolveCitations = (
  text: string,
  seen: ReadonlyMap<string, string>,
): CitedAnswer & { readonly dropped: number } => {
  const citations: Array<Citation> = []
  const numbers = new Map<string, number>()
  let dropped = 0
  const resolved = text.replace(MARKER, (_, documentId: string, pageText: string) => {
    const page = Number(pageText)
    const key = pageKey(documentId, page)
    const filename = seen.get(key)
    if (filename === undefined) {
      dropped += 1
      return ''
    }
    let n = numbers.get(key)
    if (n === undefined) {
      n = citations.length + 1
      numbers.set(key, n)
      citations.push({ n, documentId, filename, page })
    }
    return `[${n}]`
  })
  // Removing a marker can leave a space before punctuation: "krav [[x:1]]." → "krav ."
  return { text: resolved.replace(/ +([.,;:])/g, '$1').trim(), citations, dropped }
}

/** A page to show in the viewer: from a citation chip or the document list. */
export const PageRef = Schema.Struct({
  documentId: Schema.String,
  filename: Schema.String,
  page: Schema.Number,
})
export type PageRef = typeof PageRef.Type
