import { describe, it } from '@effect/vitest'
import { Effect } from 'effect'
import { HtmlLocator, HtmlScene } from 'effect/ui/html/testing'
import { Locator } from 'effect/ui/testing'
import { PdfPages } from '../PdfPages.ts'
import { PdfViewerEvent, PdfViewerNoDeps } from './PdfViewer.ts'

const source = { documentId: 'd7', filename: '13.7 Sysselsättningskrav.pdf', page: 2 }

describe('PdfViewer view', () => {
  it.effect('shows the cited page of the PDF and closes', () =>
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(PdfViewerNoDeps, { source, narrow: false })
      s.loaded('url', 'https://files.example/d7.pdf')
        .expect(Locator.tag('iframe'))
        .toHaveAttribute('src', 'https://files.example/d7.pdf#page=2')
        .click(HtmlLocator.role('button', { name: 'Close' }))
        .emitted(PdfViewerEvent.Closed())
    }),
  )

  it.effect('explains a document that has been replaced', () =>
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(PdfViewerNoDeps, { source, narrow: false })
      s.loaded('url', null).expect(Locator.text('This document has been replaced.')).toExist()
    }),
  )

  it.effect('draws the pages at the screen width on a narrow screen, and says so if it cannot', () =>
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(PdfViewerNoDeps, { source, narrow: true })
      s.loaded('url', 'https://files.example/d7.pdf')
        .expectMount(PdfPages({ url: 'https://files.example/d7.pdf', page: 2 }))
        .expect(Locator.tag('iframe'))
        .toHaveCount(0)
        .expect(Locator.text('Loading…'))
        .toExist()
        .mounted(PdfPages, { _tag: 'Shown' })
        .expect(Locator.text('Loading…'))
        .toHaveCount(0)
        .mounted(PdfPages, { _tag: 'Failed', reason: 'Could not open the PDF: network' })
        .expect(HtmlLocator.role('alert'))
        .toHaveText(/Could not show the PDF here.*Open it in a new tab instead/)
        .expect(HtmlLocator.role('link', { name: 'Open in new tab' }))
        .toHaveAttribute('href', 'https://files.example/d7.pdf#page=2')
    }),
  )
})
