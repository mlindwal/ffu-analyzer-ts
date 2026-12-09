import { Schema } from 'effect'
import { type ParsedItem, type ParsedQuantities, QuantityUnit, type UnitlessLine } from './QuantityItems.ts'

export const RevisionSide = Schema.Struct({ quantity: Schema.Number, page: Schema.Int })
export type RevisionSide = typeof RevisionSide.Type

export const ItemChange = Schema.Struct({
  text: Schema.String,
  unit: QuantityUnit,
  before: Schema.NullOr(RevisionSide),
  after: Schema.NullOr(RevisionSide),
  marked: Schema.Boolean,
  unitAssumed: Schema.Boolean,
})
export type ItemChange = typeof ItemChange.Type

export const UnitChange = Schema.Struct({ unit: QuantityUnit, before: Schema.Number, after: Schema.Number })
export type UnitChange = typeof UnitChange.Type

export const CodeChanges = Schema.Struct({
  code: Schema.String,
  heading: Schema.String,
  items: Schema.Array(ItemChange),
  totals: Schema.Array(UnitChange),
})
export type CodeChanges = typeof CodeChanges.Type

export const RevisionDocument = Schema.Struct({
  documentId: Schema.String,
  filename: Schema.String,
  revisedOn: Schema.NullOr(Schema.String),
})
export type RevisionDocument = typeof RevisionDocument.Type

export const RevisionChanges = Schema.Struct({
  current: RevisionDocument,
  previous: RevisionDocument,
  revision: Schema.NullOr(Schema.String),
  codes: Schema.Array(CodeChanges),
})
export type RevisionChanges = typeof RevisionChanges.Type

export interface RevisionSource {
  readonly document: RevisionDocument
  readonly parsed: ParsedQuantities
}

const normalText = (text: string) => text.replace(/\s+/g, ' ').trim()

const itemKey = (item: ParsedItem) => [item.code, normalText(item.text), item.unit].join('\u0000')

const unitFromPrevious = (line: UnitlessLine, previous: ReadonlyArray<ParsedItem>) =>
  (
    previous.find((item) => item.code === line.code && normalText(item.text) === normalText(line.text)) ??
    previous.find((item) => item.code === line.code)
  )?.unit

interface CurrentItems {
  readonly items: ReadonlyArray<ParsedItem>
  readonly assumed: ReadonlySet<ParsedItem>
}

const withUnitless = (previous: ReadonlyArray<ParsedItem>, current: ParsedQuantities): CurrentItems => {
  const assumed = new Set<ParsedItem>()
  for (const line of current.unitless) {
    const unit = unitFromPrevious(line, previous)
    if (unit !== undefined) assumed.add({ ...line, unit })
  }
  return {
    items: [...current.items, ...assumed].sort((a, b) => a.page - b.page),
    assumed,
  }
}

const byKey = (items: ReadonlyArray<ParsedItem>) => {
  const groups = new Map<string, Array<ParsedItem>>()
  for (const item of items) groups.set(itemKey(item), [...(groups.get(itemKey(item)) ?? []), item])
  return groups
}

const side = (item: ParsedItem | undefined): RevisionSide | null =>
  item === undefined ? null : { quantity: item.quantity, page: item.page }

const pairChanges = (
  previous: ReadonlyArray<ParsedItem>,
  current: CurrentItems,
  markedCodes: ReadonlyArray<string>,
) => {
  const marked = new Set(markedCodes)
  const before = byKey(previous)
  const after = byKey(current.items)
  const changes: Array<{ readonly code: string; readonly heading: string; readonly change: ItemChange }> = []
  for (const key of new Set([...after.keys(), ...before.keys()])) {
    const olds = before.get(key) ?? []
    const news = after.get(key) ?? []
    for (let index = 0; index < Math.max(olds.length, news.length); index += 1) {
      const old = olds[index]
      const next = news[index]
      const item = next ?? old
      if (item === undefined || old?.quantity === next?.quantity) continue
      changes.push({
        code: item.code,
        heading: item.heading,
        change: {
          text: item.text,
          unit: item.unit,
          before: side(old),
          after: side(next),
          marked: marked.has(item.code),
          unitAssumed: next !== undefined && current.assumed.has(next),
        },
      })
    }
  }
  return changes
}

const round = (value: number) => Math.round(value * 100) / 100

const sumByUnit = (items: ReadonlyArray<ParsedItem>, code: string) => {
  const sums = new Map<QuantityUnit, number>()
  for (const item of items) if (item.code === code) sums.set(item.unit, (sums.get(item.unit) ?? 0) + item.quantity)
  return sums
}

const codeTotals = (previous: ReadonlyArray<ParsedItem>, current: ReadonlyArray<ParsedItem>, code: string) => {
  const before = sumByUnit(previous, code)
  const after = sumByUnit(current, code)
  return QuantityUnit.literals.flatMap(
    (unit): Array<UnitChange> =>
      before.has(unit) || after.has(unit)
        ? [{ unit, before: round(before.get(unit) ?? 0), after: round(after.get(unit) ?? 0) }]
        : [],
  )
}

export const diffRevisions = (previous: RevisionSource, current: RevisionSource): RevisionChanges => {
  const codes = new Map<string, { heading: string; items: Array<ItemChange> }>()
  const currentItems = withUnitless(previous.parsed.items, current.parsed)
  for (const { code, heading, change } of pairChanges(
    previous.parsed.items,
    currentItems,
    current.parsed.markedCodes,
  )) {
    const entry = codes.get(code) ?? { heading, items: [] }
    entry.items.push(change)
    codes.set(code, entry)
  }
  return {
    current: current.document,
    previous: previous.document,
    revision: current.parsed.revision,
    codes: [...codes].map(([code, { heading, items }]) => ({
      code,
      heading,
      items,
      totals: codeTotals(previous.parsed.items, currentItems.items, code),
    })),
  }
}

export const changeKind = (change: ItemChange): 'added' | 'removed' | 'changed' => {
  if (change.before === null) return 'added'
  return change.after === null ? 'removed' : 'changed'
}

export const unmarkedChanges = (changes: RevisionChanges): number =>
  changes.revision === null
    ? 0
    : changes.codes.reduce((total, code) => total + code.items.filter((item) => !item.marked).length, 0)
