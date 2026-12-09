import type { Html } from 'effect/ui/html'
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
import type { OverviewMessage } from './OverviewMessage.ts'
import { pageChip, shortName } from './OverviewView.ts'

type H = Html.H<OverviewMessage>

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

const itemRow = (h: H, item: QuantityItem) =>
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
      ),
    )

const itemList = (h: H, summary: string, items: ReadonlyArray<QuantityItem>, kind: 'material-items' | 'other-items') =>
  h.details
    .class('items', kind)
    .children(h.summary.children(summary), h.ol.class('quantity-items').children(...items.map((i) => itemRow(h, i))))

const materialRow = (h: H, material: Material, items: ReadonlyArray<QuantityItem>) =>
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
      itemList(h, `${items.length} ${items.length === 1 ? 'item' : 'items'}`, items, 'material-items'),
    )

const disciplineCard = (h: H, discipline: Discipline) => {
  const byId = new Map(discipline.items.map((item) => [item.id, item]))
  const others = ungroupedItems(discipline)
  return h.section
    .key(discipline.key)
    .class('discipline')
    .children(
      h.h4.children(discipline.name),
      h.p.class('discipline-heading').children(discipline.heading),
      discipline.materials.length > 0 &&
        h.ol.class('materials').children(
          ...discipline.materials.map((material) =>
            materialRow(
              h,
              material,
              material.itemIds.flatMap((id) => byId.get(id) ?? []),
            ),
          ),
        ),
      others.length > 0 &&
        itemList(
          h,
          discipline.materials.length === 0
            ? `${others.length} items, none of them material`
            : `Other items (${others.length})`,
          others,
          'other-items',
        ),
    )
}

const byDocument = (disciplines: ReadonlyArray<Discipline>) => {
  const groups = new Map<string, Array<Discipline>>()
  for (const discipline of disciplines)
    groups.set(discipline.filename, [...(groups.get(discipline.filename) ?? []), discipline])
  return [...groups]
}

export const quantitiesView = (h: H, facts: QuantityFacts) =>
  facts.disciplines.length === 0
    ? h.p.class('status').children('No quantity lists (mängdbeskrivningar) with items were found.')
    : h.div.class('quantity-documents').children(
        ...byDocument(facts.disciplines).map(([filename, disciplines]) =>
          h.div
            .key(filename)
            .class('quantity-document')
            .children(
              h.h4
                .class('document-name')
                .attr('title', filename)
                .children(`${shortName(filename)} · ${listTitle(parseFilename(filename).title)}`),
              h.div.class('disciplines').children(...disciplines.map((d) => disciplineCard(h, d))),
            ),
        ),
      )
