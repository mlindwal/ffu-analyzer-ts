import { assert, describe, it } from '@effect/vitest'
import { Effect, Schema } from 'effect'
import { chunkPages, normalizeText } from './Chunking.ts'

// Shaped like real extracted AF text: numbered headings, short paragraphs, PDF spacing noise.
const afPage = [
  'AFB.31   Anbudsgivning',
  'Anbud ska ha kommit in senast 2025-06-02.   Anbud lämnas elektroniskt via upphandlingsverktyget.',
  '',
  '',
  '',
  'AFB.33 Anbudets form och innehåll',
  'Anbud ska vara skrivet på svenska. Anbudet ska innehålla ifyllt anbudsformulär samt efterfrågade bilagor.',
].join('\n')

const words = (text: string) => text.split(/\s+/).filter((w) => w.length > 0)

describe('normalizeText', () => {
  it('collapses spacing noise but keeps paragraph breaks', () => {
    assert.strictEqual(
      normalizeText(afPage).split('\n\n')[0],
      'AFB.31 Anbudsgivning\nAnbud ska ha kommit in senast 2025-06-02. Anbud lämnas elektroniskt via upphandlingsverktyget.',
    )
  })
})

describe('chunkPages', () => {
  it('keeps a short page in one chunk with its page number', () => {
    const chunks = chunkPages([{ page: 7, text: afPage }])
    assert.lengthOf(chunks, 1)
    assert.strictEqual(chunks[0]?.page, 7)
    assert.include(chunks[0]?.text ?? '', 'senast 2025-06-02')
  })

  it('never crosses pages and numbers chunks across the document', () => {
    const chunks = chunkPages([
      { page: 1, text: 'Sida ett.' },
      { page: 2, text: '' },
      { page: 3, text: 'Sida tre.' },
    ])
    assert.deepStrictEqual(chunks, [
      { page: 1, ordinal: 0, text: 'Sida ett.' },
      { page: 3, ordinal: 1, text: 'Sida tre.' },
    ])
  })

  it('splits a long page into overlapping chunks within the size limit', () => {
    const sentence = 'Entreprenören ska ansvara för att schaktmassor hanteras enligt gällande miljökrav. '
    const text = sentence.repeat(60)
    const chunks = chunkPages([{ page: 1, text }], { maxChars: 500, overlapChars: 100 })

    assert.isAbove(chunks.length, 5)
    for (const chunk of chunks) assert.isAtMost(chunk.text.length, 500)
    // consecutive chunks overlap
    const [first, second] = chunks
    const firstTail = first?.text.slice(-40) ?? ''
    assert.include(second?.text ?? '', firstTail.slice(firstTail.indexOf(' ') + 1))
  })

  it.effect.prop(
    'respects maxChars and keeps every ordinary word intact',
    [
      Schema.Array(Schema.String),
      Schema.Int.check(Schema.isBetween({ minimum: 50, maximum: 400 })),
      Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 40 })),
    ],
    ([pages, maxChars, overlapChars]) =>
      Effect.sync(() => {
        const input = pages.map((text, i) => ({ page: i + 1, text }))
        const chunks = chunkPages(input, { maxChars, overlapChars })
        for (const chunk of chunks) assert.isAtMost(chunk.text.length, maxChars)
        // Only a token longer than half a unit can be cut mid-word (no boundary to split at).
        const ordinary = (maxChars - overlapChars) / 2
        for (const { page, text } of input) {
          const chunkWords = new Set(chunks.filter((c) => c.page === page).flatMap((c) => words(c.text)))
          for (const word of words(normalizeText(text))) {
            if (word.length <= ordinary) assert.isTrue(chunkWords.has(word), `lost "${word}" on page ${page}`)
          }
        }
      }),
  )
})
