import { describe, it } from '@effect/vitest'
import { Effect } from 'effect'
import { HtmlLocator, HtmlScene } from 'effect/ui/html/testing'
import { Locator } from 'effect/ui/testing'
import type { DocumentSummary } from '#domain/Document'
import { DocumentListEvent, DocumentListNoDeps } from './DocumentList.ts'

const doc = (
  id: string,
  filename: string,
  fields: Pick<DocumentSummary, 'kind' | 'code' | 'title' | 'revisedOn' | 'isLatest'>,
): DocumentSummary => ({ id, filename, pageCount: 40, ...fields })

const documents: ReadonlyArray<DocumentSummary> = [
  doc('d1', '10.1 - Ej prissatt mängdbeskrivning Mark och VA.pdf', {
    kind: 'section',
    code: '10.1',
    title: 'Ej prissatt mängdbeskrivning Mark och VA',
    revisedOn: null,
    isLatest: false,
  }),
  doc('d2', 'KFU 1 Ändrings PM 2025-05-13.pdf', {
    kind: 'changeMemo',
    code: 'KFU 1',
    title: 'Ändrings PM',
    revisedOn: null,
    isLatest: true,
  }),
]

describe('DocumentList view', () => {
  it.effect('groups documents, marks superseded revisions and opens one at page 1', () =>
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(DocumentListNoDeps, {})
      s.loaded('documents', documents)
        // Change memos get a group header; a section with a single document does not.
        .expect(Locator.tag('h3'))
        .toHaveCount(1)
        .expect(Locator.className('superseded'))
        .toHaveText(/Ej prissatt mängdbeskrivning Mark och VA.*Superseded/)
        .click(HtmlLocator.role('button', { name: /KFU 1/ }))
        .emitted(
          DocumentListEvent.OpenedDocument({
            source: { documentId: 'd2', filename: 'KFU 1 Ändrings PM 2025-05-13.pdf', page: 1 },
          }),
        )
    }),
  )

  it.effect('says so when nothing has been processed', () =>
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(DocumentListNoDeps, {})
      s.loaded('documents', [])
        .expect(Locator.text('No documents yet. Choose the PDFs of a tender package to start.'))
        .toExist()
    }),
  )
})
