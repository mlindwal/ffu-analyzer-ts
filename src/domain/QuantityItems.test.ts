import { assert, describe, it } from '@effect/vitest'
import { parseAmount, parseQuantityPages, revisionLetter } from './QuantityItems.ts'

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

  const revisionA = (n: number, ...lines: ReadonlyArray<string>) =>
    page(n, 'DATUM BET. SIDA', '2025-02-13 A', 'HL 20000520 2025-05-13', 'KOD TEXT ENHET MÄNGD À-PRIS BELOPP', ...lines)

  it('reads the revision letter from the page header; the first edition has none', () => {
    assert.strictEqual(revisionLetter([revisionA(1)]), 'A')
    assert.strictEqual(revisionLetter([page(1, 'DATUM BET. SIDA', '2025-02-13', 'HL 20000520')]), null)
  })

  it('strips revision marks from lines, notes the codes they mark, and leaves discipline letters alone', () => {
    const parsed = parseQuantityPages([
      revisionA(
        52,
        'C TERRASSERING, PÅLNING, MARKFÖRSTÄRKNING, LAGER I MARK M M',
        'CEC.3111 Kringfyllning för va-ledning',
        'A Fall A m3 24900',
        'A Fall B m3 1210',
        'DCK.252 Erosionsskydd av jord- och krossmaterial i vatten',
        'Avser ER3 utförs med F-lager 0-90 tjocklek 200mm Fall A m3 2000',
      ),
    ])
    assert.deepStrictEqual(
      parsed.items.map((item) => `${item.code} ${item.text} ${item.quantity}`),
      [
        'CEC.3111 Fall A 24900',
        'CEC.3111 Fall B 1210',
        'DCK.252 Avser ER3 utförs med F-lager 0-90 tjocklek 200mm Fall A 2000',
      ],
    )
    assert.deepStrictEqual(parsed.markedCodes, ['CEC.3111'])
    assert.deepStrictEqual(
      parsed.disciplines.map((d) => d.letter),
      ['C'],
    )
  })

  it('counts a mark on prose for the code it stands under, and drops a code reference wrapped onto a quantity line', () => {
    const parsed = parseQuantityPages([
      revisionA(
        23,
        'BFD.12 Stubbrytning inom område för väg, plan o d',
        'A Mängd och ersättning ingår i konto BFB.1 I konto ingår mängd och ersättning för',
        'BFD.13 st 5000',
      ),
    ])
    assert.deepStrictEqual(
      parsed.items.map((item) => [item.code, item.text, item.quantity]),
      [['BFD.12', '', 5000]],
    )
    assert.deepStrictEqual(parsed.markedCodes, ['BFD.12'])
  })

  it('keeps a marked line that lost its unit apart, and ignores unmarked prose ending in a number', () => {
    const parsed = parseQuantityPages([
      revisionA(
        47,
        'CEB.11222 Fyllning kategori B med bland- och finkornig jord för väg, plan o d',
        'I mängd ingår mängd och ersättning för konto CEC.42',
        'A Fall A 18 924',
        'CEB.1123 Fyllning kategori C med jord- och krossmaterial för väg, plan o d',
        '20 000 kbm, 40 000 kbm samt då efterföljande fyllning utförts med intervall om 20 000',
      ),
    ])
    assert.deepStrictEqual(parsed.items, [])
    assert.deepStrictEqual(parsed.unitless, [
      {
        code: 'CEB.11222',
        heading: 'Fyllning kategori B med bland- och finkornig jord för väg, plan o d',
        text: 'Fall A',
        quantity: 18924,
        page: 47,
      },
    ])
  })
})
