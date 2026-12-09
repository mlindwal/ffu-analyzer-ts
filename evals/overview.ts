import type { OverviewView, Source } from '#domain/Overview'
import type { QuantityItem } from '#domain/Quantities'

export interface OverviewCase {
  readonly id: string
  readonly section: 'project' | 'timeline' | 'quantities'
  readonly candidates: (view: OverviewView) => ReadonlyArray<{ readonly text: string; readonly source: Source }>
  readonly fact: RegExp
  readonly file: string
  readonly pages: ReadonlyArray<number>
}

const AF = '09.1 AF'

const projectValue = (field: 'client' | 'contractForm' | 'paymentForm') => (view: OverviewView) => {
  const value = view.project.facts?.[field]
  return value == null ? [] : [{ text: value.value, source: value.source }]
}

const sites = (role: 'main' | 'deposit') => (view: OverviewView) =>
  (view.project.facts?.sites ?? [])
    .filter((site) => site.role === role)
    .map((site) => ({ text: site.name, source: site.source }))

const milestones = (kind: string) => (view: OverviewView) =>
  (view.timeline.facts?.milestones ?? [])
    .filter((m) => m.kind === kind)
    .map((m) => ({ text: `${m.date ?? ''} ${m.when}`, source: m.source }))

const disciplinesOf = (view: OverviewView, file: string) =>
  (view.quantities.facts?.disciplines ?? []).filter((d) => d.filename.startsWith(file))

const firstSource = (items: ReadonlyArray<QuantityItem>): Source | null => {
  const [first] = items
  return first === undefined
    ? null
    : { documentId: first.documentId, filename: first.filename, page: first.page, quote: '' }
}

const materialSum = (file: string, name: RegExp, unit: string) => (view: OverviewView) => {
  const matching = disciplinesOf(view, file).flatMap((discipline) =>
    discipline.materials
      .filter((material) => name.test(material.name) && material.totals.some((t) => t.unit === unit))
      .map((material) => ({ material, items: discipline.items.filter((i) => material.itemIds.includes(i.id)) })),
  )
  const source = firstSource(matching.flatMap((m) => m.items.filter((item) => item.unit === unit)))
  if (source === null) return []
  const sum = matching.reduce(
    (total, { material }) => total + (material.totals.find((t) => t.unit === unit)?.quantity ?? 0),
    0,
  )
  return [
    { text: `${matching.map((m) => m.material.name).join(', ')}: ${Math.round(sum * 100) / 100} ${unit}`, source },
  ]
}

const itemCount = (file: string) => (view: OverviewView) => {
  const items = disciplinesOf(view, file).flatMap((discipline) => discipline.items)
  const source = firstSource(items)
  return source === null ? [] : [{ text: `${items.length} items`, source }]
}

const MARK = '10.1'
const BELYSNING = '10.2'

export const overviewCases: ReadonlyArray<OverviewCase> = [
  { id: 'client', section: 'project', candidates: projectValue('client'), fact: /ljungby/i, file: AF, pages: [3] },
  {
    id: 'contract-form',
    section: 'project',
    candidates: projectValue('contractForm'),
    fact: /utförandeentreprenad.*AB ?04/i,
    file: AF,
    pages: [4],
  },
  {
    id: 'payment-form',
    section: 'project',
    candidates: projectValue('paymentForm'),
    fact: /mängd.*index/i,
    file: AF,
    pages: [4],
  },
  { id: 'main-site', section: 'project', candidates: sites('main'), fact: /ekalund/i, file: AF, pages: [3, 4] },
  {
    id: 'deposit-myrebobacken',
    section: 'project',
    candidates: sites('deposit'),
    fact: /myrebobacken/i,
    file: '',
    pages: [],
  },
  {
    id: 'deposit-nv-ekalund',
    section: 'project',
    candidates: sites('deposit'),
    fact: /NV om Ekalund/i,
    file: '',
    pages: [],
  },
  {
    id: 'bid-validity',
    section: 'timeline',
    candidates: milestones('bidValidity'),
    fact: /120 dagar/i,
    file: AF,
    pages: [8],
  },
  { id: 'start', section: 'timeline', candidates: milestones('start'), fact: /2025-08/, file: AF, pages: [29] },
  {
    id: 'completion',
    section: 'timeline',
    candidates: milestones('completion'),
    fact: /2027-05-21/,
    file: AF,
    pages: [29],
  },
  {
    id: 'warranty',
    section: 'timeline',
    candidates: milestones('warranty'),
    fact: /(fem|5) år/i,
    file: AF,
    pages: [29, 35],
  },
  {
    id: 'questions-deadline',
    section: 'timeline',
    candidates: milestones('questionsDeadline'),
    fact: /\S/,
    file: AF,
    pages: [7, 8],
  },
  { id: 'items-10.1', section: 'quantities', candidates: itemCount(MARK), fact: /^255 items$/, file: MARK, pages: [] },
  {
    id: 'items-10.2',
    section: 'quantities',
    candidates: itemCount(BELYSNING),
    fact: /^34 items$/,
    file: BELYSNING,
    pages: [],
  },
  {
    id: 'lighting-columns',
    section: 'quantities',
    candidates: materialSum(BELYSNING, /^(?!.*(foundation|connection|fuse)).*(column|pole|mast)/i, 'st'),
    fact: /: 121 st$/,
    file: BELYSNING,
    pages: [],
  },
  {
    id: 'luminaires',
    section: 'quantities',
    candidates: materialSum(BELYSNING, /luminaire|light fitting|lantern/i, 'st'),
    fact: /: 185 st$/,
    file: BELYSNING,
    pages: [],
  },
  {
    id: 'kerbs',
    section: 'quantities',
    candidates: materialSum(MARK, /kerb/i, 'm'),
    fact: /: 345 m$/,
    file: MARK,
    pages: [],
  },
  {
    id: 'concrete-pipes',
    section: 'quantities',
    candidates: materialSum(MARK, /^(?!.*culvert).*concrete.*pipe/i, 'm'),
    fact: /: 7190 m$/,
    file: MARK,
    pages: [95, 96],
  },
  {
    id: 'asphalt',
    section: 'quantities',
    candidates: materialSum(MARK, /^(?!.*(removal|milling|demolition)).*asphalt/i, 'ton'),
    fact: /: \d+(\.\d+)? ton$/,
    file: MARK,
    pages: [],
  },
]

export interface OverviewScore {
  readonly id: string
  readonly pass: boolean
  readonly found: string | null
}

const sourceMatches = (testCase: OverviewCase, source: Source) =>
  source.filename.startsWith(testCase.file) && (testCase.pages.length === 0 || testCase.pages.includes(source.page))

export const scoreOverview = (view: OverviewView, testCase: OverviewCase): OverviewScore => {
  const candidates = testCase.candidates(view)
  const hit = candidates.find((c) => testCase.fact.test(c.text) && sourceMatches(testCase, c.source))
  const shown = hit ?? candidates[0]
  return {
    id: testCase.id,
    pass: hit !== undefined,
    found: shown === undefined ? null : `${shown.text} (${shown.source.filename} p. ${shown.source.page})`,
  }
}
