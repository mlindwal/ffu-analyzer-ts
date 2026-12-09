import { Schema } from 'effect'

export const Citation = Schema.Struct({
  n: Schema.Number,
  documentId: Schema.String,
  filename: Schema.String,
  page: Schema.Number,
})
export type Citation = typeof Citation.Type

export const CitedAnswer = Schema.Struct({
  text: Schema.String,
  citations: Schema.Array(Citation),
})
export type CitedAnswer = typeof CitedAnswer.Type

export const citationMarker = (documentId: string, page: number) => `[[${documentId}:${page}]]`

const MARKER = /\[\[([^\]\s:]+):(\d+)\]\]/g

export const pageKey = (documentId: string, page: number) => `${documentId}:${page}`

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
  return { text: resolved.replace(/ +([.,;:])/g, '$1').trim(), citations, dropped }
}

const UNFINISHED_MARKER = /\[\[[^\]\n]*\]?$|\[$/

export const withoutUnfinishedMarker = (text: string): string => text.replace(UNFINISHED_MARKER, '')

export const resolvePartialCitations = (text: string, seen: ReadonlyMap<string, string>): CitedAnswer => {
  const { text: resolved, citations } = resolveCitations(withoutUnfinishedMarker(text), seen)
  return { text: resolved, citations }
}

export const PageRef = Schema.Struct({
  documentId: Schema.String,
  filename: Schema.String,
  page: Schema.Number,
})
export type PageRef = typeof PageRef.Type
