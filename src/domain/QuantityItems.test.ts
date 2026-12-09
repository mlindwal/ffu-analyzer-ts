import { assert, describe, it } from '@effect/vitest'
import { parseAmount, parseQuantityPages } from './QuantityItems.ts'

const page = (n: number, ...lines: ReadonlyArray<string>) => ({ page: n, text: lines.join('\n') })

const markOchVa = [
  page(
    1,
    'KOD TEXT ENHET MÄNGD À-PRIS BELOPP',
    'B',
    'FÖRARBETEN, HJÄLPARBETEN, SANERINGSARBETEN,',
    'FLYTTNING, DEMONTERING, RIVNING, RÖJNING M M',
    'Vid arbeten som utföra i och i anslutning till arbetsområdet ska skyddsåtgärder vidtas',
    'BBB.1',
    'Mark- och vattenförhållanden, förutsättningar för dimensionering m',
    'arbetet med förläggning och schaktning av ny ledning påbörjas. kontroll utförs minst 10',
  ),
  page(
    40,
    'C TERRASSERING, PÅLNING, MARKFÖRSTÄRKNING, LAGER I MARK M M',
    'CB SCHAKT',
    'CBB.32 Jordschakt för el- och telekabel o d',
    'I konto ingår mängd och ersättning för konto CBB.3131',
    'Fall A m3 163',
    'Fall A jordmån m3 57 500',
    'A Fall B, Tjocklek 420 mm (väg) m3 1074,4',
    '• vara avsedd för lägst tryckklass PN 10',
    'Material: SS 2333',
  ),
  page(95, 'PBB.421 Ledning av betongrör, normalavloppsrör, i ledningsgrav', 'D150BTG m 680', 'TRUMÖGA 150BTG st 28'),
]

const belysning = [
  page(
    2,
    'S APPARATER, UTRUSTNING, KABLAR M M I EL-',
    'OCH TELESYSTEM',
    'D MARKÖVERBYGGNADER,',
    'ANLÄGGNINGSKOMPLETTERINGAR M.M.',
  ),
  page(
    7,
    'SBC.21 Stolpar och master för vägbelysning e d',
    '"S6" typ Cetong 127/1300 R st 63 0,00',
    '"S7" Stålstolpe 8m, typ Moramast MMSH80EO RL',
    'R st 41 0,00',
    '"S1" Eftergivlig stolpe 10m med 2m arm, typ',
    'Absorbent HE100E20, E77 715 85 R st 4 0,00',
  ),
]

describe('parseAmount', () => {
  it('reads Swedish numbers with space-grouped thousands and decimal commas', () => {
    assert.deepStrictEqual(
      ['163', '57 500', '1074,4', '0,5', '1 316 411,15'].map(parseAmount),
      [163, 57500, 1074.4, 0.5, 1316411.15],
    )
  })
})

describe('parseQuantityPages', () => {
  it('reads each quantity line under its AMA code, and skips prose that ends in a number', () => {
    const { items } = parseQuantityPages(markOchVa)
    assert.deepStrictEqual(
      items.map((i) => [i.code, i.text, i.quantity, i.unit, i.page]),
      [
        ['CBB.32', 'Fall A', 163, 'm3', 40],
        ['CBB.32', 'Fall A jordmån', 57500, 'm3', 40],
        ['CBB.32', 'A Fall B, Tjocklek 420 mm (väg)', 1074.4, 'm3', 40],
        ['PBB.421', 'D150BTG', 680, 'm', 95],
        ['PBB.421', 'TRUMÖGA 150BTG', 28, 'st', 95],
      ],
    )
    assert.strictEqual(items[0]?.heading, 'Jordschakt för el- och telekabel o d')
  })

  it('takes discipline headings from the document, joining wrapped lines', () => {
    assert.deepStrictEqual(
      parseQuantityPages(markOchVa).disciplines.map((d) => [d.letter, d.heading, d.page]),
      [
        ['B', 'FÖRARBETEN, HJÄLPARBETEN, SANERINGSARBETEN, FLYTTNING, DEMONTERING, RIVNING, RÖJNING M M', 1],
        ['C', 'TERRASSERING, PÅLNING, MARKFÖRSTÄRKNING, LAGER I MARK M M', 40],
      ],
    )
    assert.deepStrictEqual(
      parseQuantityPages(belysning).disciplines.map((d) => d.heading),
      ['APPARATER, UTRUSTNING, KABLAR M M I EL- OCH TELESYSTEM', 'MARKÖVERBYGGNADER, ANLÄGGNINGSKOMPLETTERINGAR M.M.'],
    )
  })

  it('reads the R/O column and empty price of electrical lists, and joins a label that wraps onto the quantity line', () => {
    assert.deepStrictEqual(
      parseQuantityPages(belysning).items.map((i) => [i.text, i.quantity, i.unit]),
      [
        ['"S6" typ Cetong 127/1300', 63, 'st'],
        ['"S7" Stålstolpe 8m, typ Moramast MMSH80EO RL', 41, 'st'],
        ['"S1" Eftergivlig stolpe 10m med 2m arm, typ Absorbent HE100E20, E77 715 85', 4, 'st'],
      ],
    )
  })

  it('takes the title of a code from the next line when the code stands alone', () => {
    const { items } = parseQuantityPages([page(3, 'DCB.212', 'Förstärkningslager kategori B', 'Fall A m3 16 500')])
    assert.deepStrictEqual(
      items.map((i) => [i.code, i.heading]),
      [['DCB.212', 'Förstärkningslager kategori B']],
    )
  })
})
