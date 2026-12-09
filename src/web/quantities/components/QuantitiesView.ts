import type { Html } from 'effect/ui/html'
import type { PageRef } from '#domain/Citations'
import { parseFilename } from '#domain/FfuDocument'
import {
  type Discipline,
  listTitle,
  type Material,
  type QuantityFacts,
  type QuantityItem,
  ungroupedItems,
} from '#domain/Quantities'
import type { QuantityUnit } from '#domain/QuantityItems'
import { pageChip, shortName } from '../../kit/pageChip.ts'
import { balanceColumns, type Placed } from '../balanceColumns.ts'

type Open<M> = (ref: PageRef) => M

const UNIT_LABEL: Record<QuantityUnit, string> = {
  m: 'm',
  m2: 'm²',
  m3: 'm³',
  st: 'pcs',
  ton: 't',
  kg: 'kg',
  tim: 'h',
  km: 'km',
  ha: 'ha',
}

const NUMBER = new Intl.NumberFormat('sv-SE', { maximumFractionDigits: 2 })

export const formatQuantity = (quantity: number, unit: QuantityUnit) => `${NUMBER.format(quantity)} ${UNIT_LABEL[unit]}`

export const documentLabel = (filename: string) =>
  `${shortName(filename)} · ${listTitle(parseFilename(filename).title)}`

export const DISCIPLINE_ATTRIBUTE = 'data-discipline'

const itemRow = <M>(h: Html.H<M>, item: QuantityItem, open: Open<M>) =>
  h.li
    .key(`${item.id}`)
    .class('quantity-item')
    .children(
      h.span.class('item-code').children(item.code),
      h.span.class('item-text').children(item.text || item.heading),
      h.span.class('item-amount').children(formatQuantity(item.quantity, item.unit)),
      pageChip(
        h,
        { documentId: item.documentId, filename: item.filename, page: item.page },
        `${item.filename}, page ${item.page}: ${item.code} ${item.heading}`,
        open,
      ),
    )

const itemList = <M>(
  h: Html.H<M>,
  summary: string,
  items: ReadonlyArray<QuantityItem>,
  kind: 'material-items' | 'other-items',
  open: Open<M>,
) =>
  h.details
    .class('items', kind)
    .children(
      h.summary.children(summary),
      h.ol.class('quantity-items').children(...items.map((item) => itemRow(h, item, open))),
    )

const materialRow = <M>(h: Html.H<M>, material: Material, items: ReadonlyArray<QuantityItem>, open: Open<M>) =>
  h.li
    .key(material.name)
    .class('material')
    .children(
      h.div
        .class('material-head')
        .children(
          h.span.class('material-name').children(material.name),
          h.span
            .class('material-total')
            .children(material.totals.map((t) => formatQuantity(t.quantity, t.unit)).join(' + ')),
        ),
      h.span.class('material-description').children(material.description),
      itemList(h, `${items.length} ${items.length === 1 ? 'item' : 'items'}`, items, 'material-items', open),
    )

const othersSummary = (discipline: Discipline, count: number) =>
  discipline.materials.length === 0 ? `${count} items, none of them material` : `Other items (${count})`

const disciplineCard = <M>(h: Html.H<M>, { value: discipline, index }: Placed<Discipline>, open: Open<M>) => {
  const byId = new Map(discipline.items.map((item) => [item.id, item]))
  const others = ungroupedItems(discipline)
  return h.section
    .key(discipline.key)
    .class('discipline')
    .attr(DISCIPLINE_ATTRIBUTE, discipline.key)
    .style({ order: `${index}` })
    .children(
      h.h3.children(discipline.name),
      h.p.class('discipline-heading').children(discipline.heading),
      discipline.materials.length > 0 &&
        h.ol.class('materials').children(
          ...discipline.materials.map((material) =>
            materialRow(
              h,
              material,
              material.itemIds.flatMap((id) => byId.get(id) ?? []),
              open,
            ),
          ),
        ),
      others.length > 0 && itemList(h, othersSummary(discipline, others.length), others, 'other-items', open),
    )
}

const CARD_HEAD = 70
const MATERIAL_ROW = 85
const OTHERS_ROW = 35

export const estimatedHeight = (discipline: Discipline) =>
  CARD_HEAD + discipline.materials.length * MATERIAL_ROW + (ungroupedItems(discipline).length > 0 ? OTHERS_ROW : 0)

const disciplineColumns = <M>(h: Html.H<M>, disciplines: ReadonlyArray<Discipline>, open: Open<M>) =>
  h.div.class('disciplines').children(
    ...balanceColumns(disciplines, estimatedHeight).map((column, side) =>
      h.div
        .key(side === 0 ? 'left' : 'right')
        .class('discipline-column')
        .children(...column.map((placed) => disciplineCard(h, placed, open))),
    ),
  )

export const byDocument = (disciplines: ReadonlyArray<Discipline>): Array<readonly [string, Array<Discipline>]> => {
  const groups = new Map<string, Array<Discipline>>()
  for (const discipline of disciplines)
    groups.set(discipline.filename, [...(groups.get(discipline.filename) ?? []), discipline])
  return [...groups]
}

export const quantitiesView = <M>(h: Html.H<M>, facts: QuantityFacts, open: Open<M>) =>
  facts.disciplines.length === 0
    ? h.p.class('status').children('No quantity lists (mängdbeskrivningar) with items were found.')
    : h.div.class('quantity-documents').children(
        ...byDocument(facts.disciplines).map(([filename, disciplines]) =>
          h.div
            .key(filename)
            .class('quantity-document')
            .children(
              h.h2.class('document-name').attr('title', filename).children(documentLabel(filename)),
              disciplineColumns(h, disciplines, open),
            ),
        ),
      )
