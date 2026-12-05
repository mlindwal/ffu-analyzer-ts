import { describe, it } from '@effect/vitest'
import { Effect } from 'effect'
import { HtmlLocator, HtmlScene } from 'effect/ui/html/testing'
import { Locator } from 'effect/ui/testing'
import { PdfViewerEvent, PdfViewerNoDeps } from './PdfViewer.ts'

const source = { documentId: 'd7', filename: '13.7 Sysselsättningskrav.pdf', page: 2 }

describe('PdfViewer view', () => {
  it.effect('shows the cited page of the PDF and closes', () =>
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(PdfViewerNoDeps, { source })
      s.loaded('url', 'https://files.example/d7.pdf')
        .expect(Locator.tag('iframe'))
        .toHaveAttribute('src', 'https://files.example/d7.pdf#page=2')
        .click(HtmlLocator.role('button', { name: 'Close' }))
        .emitted(PdfViewerEvent.Closed())
    }),
  )

  it.effect('explains a document that has been replaced', () =>
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(PdfViewerNoDeps, { source })
      s.loaded('url', null).expect(Locator.text('This document has been replaced.')).toExist()
    }),
  )
})
