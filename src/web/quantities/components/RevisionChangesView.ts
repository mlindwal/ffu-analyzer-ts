import type { Html } from 'effect/ui/html'
import type { PageRef } from '#domain/Citations'
import {
  type CodeChanges,
  changeKind,
  type ItemChange,
  type RevisionChanges,
  type RevisionDocument,
  type RevisionSide,
  type UnitChange,
} from '#domain/QuantityChanges'
import { pageChip } from '../../kit/pageChip.ts'
import { formatNumber, formatQuantity, unitLabel } from '../formatQuantity.ts'
import { ANCHOR_ATTRIBUTE } from '../ScrollToAnchor.ts'

type Open<M> = (ref: PageRef) => M

export const revisionAnchor = (changes: RevisionChanges) => `changes-${changes.current.documentId}`

export const revisionName = (changes: RevisionChanges) => {
  const letter = changes.revision === null ? 'This revision' : `Rev. ${changes.revision}`
  return changes.current.revisedOn === null ? letter : `${letter} (${changes.current.revisedOn})`
}

const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`

export const changeCount = (changes: RevisionChanges) =>
  changes.codes.reduce((total, code) => total + code.items.length, 0)

const countsByKind = (changes: RevisionChanges) => {
  const counts = { changed: 0, added: 0, removed: 0 }
  for (const code of changes.codes) for (const item of code.items) counts[changeKind(item)] += 1
  return counts
}

export const changesSummary = (changes: RevisionChanges) => {
  const { changed, added, removed } = countsByKind(changes)
  const parts = [
    changed > 0 && `${changed} changed`,
    added > 0 && `${added} added`,
    removed > 0 && `${removed} removed`,
  ]
  return `${plural(changeCount(changes), 'quantity', 'quantities')} in ${plural(changes.codes.length, 'code', 'codes')}: ${parts
    .filter((part) => part !== false)
    .join(', ')}`
}

const isUnmarked = (changes: RevisionChanges, code: CodeChanges) =>
  changes.revision !== null && code.items.some((item) => !item.marked)

const sideChip = <M>(h: Html.H<M>, document: RevisionDocument, side: RevisionSide, word: string, open: Open<M>) =>
  pageChip(
    h,
    { documentId: document.documentId, filename: document.filename, page: side.page },
    `${document.filename}, page ${side.page}`,
    open,
    `${word} p. ${side.page}`,
  )

const amount = (side: RevisionSide | null) => (side === null ? '—' : formatNumber(side.quantity))

const itemRow = <M>(h: Html.H<M>, changes: RevisionChanges, item: ItemChange, open: Open<M>) =>
  h.li
    .class('item-change', changeKind(item))
    .children(
      h.span.class('item-text').children(item.text || '(no text)'),
      h.span.class('item-amount').children(`${amount(item.before)} → ${amount(item.after)} ${unitLabel(item.unit)}`),
      h.span
        .class('change-pages')
        .children(
          item.before !== null && sideChip(h, changes.previous, item.before, 'was', open),
          item.after !== null && sideChip(h, changes.current, item.after, 'now', open),
        ),
      item.unitAssumed &&
        h.p
          .class('change-flag')
          .children(`No unit in the document; ${unitLabel(item.unit)} as in the previous revision.`),
    )

const totalText = (totals: ReadonlyArray<UnitChange>) =>
  totals
    .filter((total) => total.before !== total.after)
    .map((total) => `${formatNumber(total.before)} → ${formatQuantity(total.after, total.unit)}`)
    .join(', ') || 'Total unchanged'

const codeRow = <M>(h: Html.H<M>, changes: RevisionChanges, code: CodeChanges, open: Open<M>) =>
  h.li
    .key(code.code)
    .class('code-change')
    .children(
      h.div
        .class('code-change-head')
        .children(
          h.span.class('item-code').children(code.code),
          h.span.class('code-heading').children(code.heading),
          h.span.class('code-total').children(totalText(code.totals)),
        ),
      isUnmarked(changes, code) &&
        h.p
          .class('change-flag')
          .children(`Not marked as changed in rev. ${changes.revision ?? ''}: nothing in this code carries the mark.`),
      h.ol.class('item-changes').children(...code.items.map((item) => itemRow(h, changes, item, open))),
    )

export const toCheck = (changes: RevisionChanges) => {
  const unmarked = changes.codes.filter((code) => isUnmarked(changes, code)).length
  const unitless = changes.codes.flatMap((code) => code.items).filter((item) => item.unitAssumed).length
  return [
    unmarked > 0 && `${plural(unmarked, 'code', 'codes')} changed without a revision mark`,
    unitless > 0 && `${plural(unitless, 'line', 'lines')} without a unit`,
  ].filter((part) => part !== false)
}

const notice = <M>(h: Html.H<M>, changes: RevisionChanges) => {
  const issues = toCheck(changes)
  return h.summary.class('revision-notice').children(
    h.span
      .class('revision-title')
      .attr('title', `Compared with ${changes.previous.filename}`)
      .children(`${revisionName(changes)} changed ${changesSummary(changes)}`),
    issues.length > 0 && h.span.class('revision-issues').children(`To check: ${issues.join('; ')}`),
  )
}

export const revisionChangesView = <M>(h: Html.H<M>, changes: RevisionChanges, open: Open<M>) =>
  changes.codes.length === 0
    ? h.p
        .class('revision-unchanged')
        .attr(ANCHOR_ATTRIBUTE, revisionAnchor(changes))
        .children(`${revisionName(changes)}: no quantities changed since the previous revision.`)
    : h.details
        .class('revision-changes')
        .attr(ANCHOR_ATTRIBUTE, revisionAnchor(changes))
        .children(
          notice(h, changes),
          h.ol.class('code-changes').children(...changes.codes.map((code) => codeRow(h, changes, code, open))),
        )
