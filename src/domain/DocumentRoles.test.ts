import { assert, describe, it } from '@effect/vitest'
import type { DocumentSummary } from './Document.ts'
import { documentRole, sectionSources } from './DocumentRoles.ts'
import { parseFilename } from './FfuDocument.ts'

const rolesByFilename: ReadonlyArray<readonly [string, ReturnType<typeof documentRole>]> = [
  ['09.1 AF Ekalunds Industriområde.pdf', 'administrative'],
  ['10.1 - Ej prissatt mängdbeskrivning Mark och VA rev. 2025-05-13.pdf', 'quantities'],
  ['10.2 - Ej prissatt mängdbeskrivning Belysning.pdf', 'quantities'],
  ['12.1 Ritningsförteckning rev. 2025-05-13.pdf', 'drawingList'],
  ['12.2 Ritningsförteckning Belysning.pdf', 'drawingList'],
  ['6.3 Avsteg MER Anläggning 23 rev. 2025-05-21.pdf', 'deviation'],
  ['KFU 1 Ändrings PM 2025-05-13.pdf', 'changeMemo'],
  ['13.3 PM Geoteknik.pdf', 'appendix'],
  ['13.5 Upplag Myrebobacken.pdf', 'appendix'],
  ['13.16 Beslut om att frisläppa del av område för industriområde, Länsstyrelsen.pdf', 'appendix'],
  ['Eka 3-3 3-6 Dispens odlingsröse.pdf', 'other'],
]

const summary = (filename: string, pageCount: number, isLatest = true): DocumentSummary => ({
  id: `id-${filename}`,
  pageCount,
  isLatest,
  ...parseFilename(filename),
})

const documents = [
  summary('09.1 AF Ekalunds Industriområde.pdf', 40),
  summary('KFU 2 Ändrings PM 2025-05-21.pdf', 1),
  summary('10.1 - Ej prissatt mängdbeskrivning Mark och VA.pdf', 127, false),
  summary('10.1 - Ej prissatt mängdbeskrivning Mark och VA rev. 2025-05-13.pdf', 127),
  summary('13.5 Upplag Myrebobacken.pdf', 1),
  summary('13.4 Tom bilaga.pdf', 0),
]

const ranges = (section: 'project' | 'timeline' | 'quantities') =>
  sectionSources(section, documents).map(({ document, first, last }) => [document.filename, first, last])

describe('documentRole', () => {
  it('reads the role from the change-memo prefix and the title, so numbering schemes do not matter', () => {
    for (const [filename, role] of rolesByFilename) assert.strictEqual(documentRole(parseFilename(filename)), role)
  })
})

describe('sectionSources', () => {
  it('reads the AF and the change memos in full for the timeline, and nothing else', () => {
    assert.deepStrictEqual(ranges('timeline'), [
      ['09.1 AF Ekalunds Industriområde.pdf', 1, 40],
      ['KFU 2 Ändrings PM 2025-05-21.pdf', 1, 1],
    ])
  })

  it('adds the first page of every other current document for the project, skipping superseded and empty ones', () => {
    assert.deepStrictEqual(ranges('project'), [
      ['09.1 AF Ekalunds Industriområde.pdf', 1, 40],
      ['KFU 2 Ändrings PM 2025-05-21.pdf', 1, 1],
      ['10.1 - Ej prissatt mängdbeskrivning Mark och VA rev. 2025-05-13.pdf', 1, 1],
      ['13.5 Upplag Myrebobacken.pdf', 1, 1],
    ])
  })

  it('reads the current quantity lists in full for the quantities, and nothing else', () => {
    assert.deepStrictEqual(ranges('quantities'), [
      ['10.1 - Ej prissatt mängdbeskrivning Mark och VA rev. 2025-05-13.pdf', 1, 127],
    ])
  })

  it('pairs a quantity list with its previous revision, and only for the quantities', () => {
    const previous = (section: 'project' | 'quantities') =>
      sectionSources(section, documents).map((source) => source.previous?.filename ?? null)
    assert.deepStrictEqual(previous('quantities'), ['10.1 - Ej prissatt mängdbeskrivning Mark och VA.pdf'])
    assert.isTrue(previous('project').every((filename) => filename === null))
  })
})
