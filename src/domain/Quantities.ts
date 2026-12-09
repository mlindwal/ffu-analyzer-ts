import { Effect, Schema } from 'effect'
import { RevisionChanges } from './QuantityChanges.ts'
import { type ParsedQuantities, QuantityUnit } from './QuantityItems.ts'

export const QuantityItem = Schema.Struct({
  id: Schema.Int,
  documentId: Schema.String,
  filename: Schema.String,
  code: Schema.String,
  heading: Schema.String,
  text: Schema.String,
  unit: QuantityUnit,
  quantity: Schema.Number,
  page: Schema.Int,
})
export type QuantityItem = typeof QuantityItem.Type

export const Total = Schema.Struct({ unit: QuantityUnit, quantity: Schema.Number })
export type Total = typeof Total.Type

export const Material = Schema.Struct({
  name: Schema.String,
  description: Schema.String,
  itemIds: Schema.Array(Schema.Int),
  totals: Schema.Array(Total),
})
export type Material = typeof Material.Type

export const Discipline = Schema.Struct({
  key: Schema.String,
  heading: Schema.String,
  name: Schema.String,
  filename: Schema.String,
  items: Schema.Array(QuantityItem),
  materials: Schema.Array(Material),
})
export type Discipline = typeof Discipline.Type

export const QuantityFacts = Schema.Struct({
  disciplines: Schema.Array(Discipline),
  revisions: Schema.Array(RevisionChanges).pipe(Schema.withDecodingDefaultKey(Effect.succeed([]))),
})
export type QuantityFacts = typeof QuantityFacts.Type

export const MaterialGrouping = Schema.Struct({
  name: Schema.String,
  materials: Schema.Array(
    Schema.Struct({ name: Schema.String, description: Schema.String, itemIds: Schema.Array(Schema.Int) }),
  ),
})
export type MaterialGrouping = typeof MaterialGrouping.Type

export interface QuantityDocument {
  readonly documentId: string
  readonly filename: string
  readonly code: string | null
  readonly title: string
  readonly parsed: ParsedQuantities
}

const LIST_TITLE = /^(ej prissatt )?mängd(beskrivning|förteckning)( med beskrivning)?\s*/i

export const listTitle = (title: string): string => title.replace(LIST_TITLE, '') || title

const sentenceCase = (heading: string) => heading.charAt(0) + heading.slice(1).toLowerCase()

export const groupDisciplines = (documents: ReadonlyArray<QuantityDocument>): Array<Discipline> => {
  const disciplines = new Map<string, Discipline & { items: Array<QuantityItem> }>()
  let nextId = 1
  for (const document of documents) {
    const fallback = listTitle(document.title)
    for (const parsed of document.parsed.items) {
      const letter = parsed.code.charAt(0)
      const heading = document.parsed.disciplines.find((d) => d.letter === letter)?.heading
      const key = `${document.code ?? document.filename}-${heading === undefined ? 'all' : letter}`
      const discipline = disciplines.get(key) ?? {
        key,
        heading: heading === undefined ? fallback : sentenceCase(heading),
        name: '',
        filename: document.filename,
        items: [],
        materials: [],
      }
      discipline.items.push({ id: nextId, documentId: document.documentId, filename: document.filename, ...parsed })
      nextId += 1
      disciplines.set(key, discipline)
    }
  }
  return [...disciplines.values()]
}

const roundQuantity = (quantity: number) => Math.round(quantity * 100) / 100

export const totalsOf = (items: ReadonlyArray<QuantityItem>): Array<Total> => {
  const byUnit = new Map<QuantityItem['unit'], number>()
  for (const item of items) byUnit.set(item.unit, (byUnit.get(item.unit) ?? 0) + item.quantity)
  return [...byUnit].map(([unit, quantity]) => ({ unit, quantity: roundQuantity(quantity) }))
}

export interface Grouped {
  readonly discipline: Discipline
  readonly dropped: number
}

export const applyGrouping = (discipline: Discipline, grouping: MaterialGrouping): Grouped => {
  const byId = new Map(discipline.items.map((item) => [item.id, item]))
  const used = new Set<number>()
  let dropped = 0
  const materials = grouping.materials.flatMap((material): Array<Material> => {
    const items = material.itemIds.flatMap((id) => {
      const item = byId.get(id)
      if (item === undefined || used.has(id)) {
        dropped += 1
        return []
      }
      used.add(id)
      return [item]
    })
    if (items.length === 0) return []
    return [
      {
        name: material.name,
        description: material.description,
        itemIds: items.map((item) => item.id),
        totals: totalsOf(items),
      },
    ]
  })
  return { discipline: { ...discipline, name: grouping.name.trim() || discipline.heading, materials }, dropped }
}

export const ungroupedItems = (discipline: Discipline): Array<QuantityItem> => {
  const grouped = new Set(discipline.materials.flatMap((material) => material.itemIds))
  return discipline.items.filter((item) => !grouped.has(item.id))
}
