/**
 * Renders an answer's Markdown without raw HTML (Effect UI's Markdown parser
 * and fold), turning `[n]` references into buttons for their sources.
 */
import { type Html, Markdown, MarkdownParser } from 'effect/ui/html'
import type { Citation } from '#domain/Citations'

const REFERENCE = /\[(\d+)\]/g

export const AnswerView = <M>(
  h: Html.H<M>,
  options: {
    readonly markdown: string
    readonly citations: ReadonlyArray<Citation>
    readonly onCite: (citation: Citation) => M
  },
) => {
  const byNumber = new Map(options.citations.map((c) => [c.n, c]))
  const chip = (citation: Citation) =>
    h.button
      .attr('type', 'button')
      .class('cite')
      .attr('title', `${citation.filename}, p. ${citation.page}`)
      .attr('aria-label', `Source ${citation.n}: ${citation.filename}, page ${citation.page}`)
      .on('click', options.onCite(citation))
      .children(`${citation.n}`)

  const { document } = MarkdownParser.parseMarkdownLenient(options.markdown)
  return Markdown.view(h, document, {
    views: {
      Text: (h, { value }) => {
        const parts: Array<ReturnType<typeof chip> | string> = []
        let last = 0
        for (const match of value.matchAll(REFERENCE)) {
          const citation = byNumber.get(Number(match[1]))
          if (citation === undefined) continue
          parts.push(value.slice(last, match.index), chip(citation))
          last = match.index + match[0].length
        }
        if (parts.length === 0) return value
        return h.span.children(...parts, value.slice(last))
      },
    },
  }).class('answer')
}

export const SourceList = <M>(
  h: Html.H<M>,
  options: { readonly citations: ReadonlyArray<Citation>; readonly onCite: (citation: Citation) => M },
) =>
  options.citations.length > 0 &&
  h.ol
    .class('sources')
    .attr('aria-label', 'Sources')
    .children(
      ...options.citations.map((c) =>
        h.li.key(`${c.n}`).children(
          h.button
            .attr('type', 'button')
            .class('source')
            .on('click', options.onCite(c))
            .children(
              h.span.class('ref').children(`${c.n}`),
              h.span.class('file').children(c.filename),
              h.span.class('page').children(`p. ${c.page}`),
            ),
        ),
      ),
    )
