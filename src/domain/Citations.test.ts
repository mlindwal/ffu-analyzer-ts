import { assert, describe, it } from '@effect/vitest'
import { citationMarker, pageKey, resolveCitations } from './Citations.ts'

const seen = new Map([
  [pageKey('doc-7', 1), '13.7 Sysselsättningskrav.pdf'],
  [pageKey('doc-2', 14), 'AF 09.1 Administrativa föreskrifter.pdf'],
])

describe('resolveCitations', () => {
  it('numbers sources in order of first use and reuses numbers', () => {
    const answer = resolveCitations(
      `Leverantören ska erbjuda en heltidstjänst ${citationMarker('doc-7', 1)}. ` +
        `Anbud ska lämnas senast 2025-06-02 ${citationMarker('doc-2', 14)}, ` +
        `och kravet gäller hela avtalstiden ${citationMarker('doc-7', 1)}.`,
      seen,
    )
    assert.strictEqual(
      answer.text,
      'Leverantören ska erbjuda en heltidstjänst [1]. Anbud ska lämnas senast 2025-06-02 [2], och kravet gäller hela avtalstiden [1].',
    )
    assert.deepStrictEqual(answer.citations, [
      { n: 1, documentId: 'doc-7', filename: '13.7 Sysselsättningskrav.pdf', page: 1 },
      { n: 2, documentId: 'doc-2', filename: 'AF 09.1 Administrativa föreskrifter.pdf', page: 14 },
    ])
    assert.strictEqual(answer.dropped, 0)
  })

  it('drops markers for pages the model never saw', () => {
    const answer = resolveCitations(
      `Vite förfaller vid försening ${citationMarker('doc-2', 99)}. Se även ${citationMarker('doc-404', 1)}.`,
      seen,
    )
    assert.strictEqual(answer.text, 'Vite förfaller vid försening. Se även.')
    assert.lengthOf(answer.citations, 0)
    assert.strictEqual(answer.dropped, 2)
  })

  it('leaves text without markers untouched', () => {
    const answer = resolveCitations('Jag hittar inget om det i underlaget.', seen)
    assert.deepStrictEqual(answer, { text: 'Jag hittar inget om det i underlaget.', citations: [], dropped: 0 })
  })
})
