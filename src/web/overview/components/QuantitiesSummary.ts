import type { Html } from 'effect/ui/html'
import type { Discipline, QuantityFacts } from '#domain/Quantities'
import type { RevisionChanges } from '#domain/QuantityChanges'
import { byDocument, documentLabel } from '../../quantities/components/QuantitiesView.ts'
import { changesSummary, revisionAnchor, revisionName } from '../../quantities/components/RevisionChangesView.ts'
import { OverviewMessage } from './OverviewMessage.ts'

type H = Html.H<OverviewMessage>

const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? '' : 's'}`

const disciplineLink = (h: H, discipline: Discipline) =>
  h.li
    .key(discipline.key)
    .class('discipline-link')
    .children(
      h.button
        .attr('type', 'button')
        .class('link')
        .on('click', OverviewMessage.ClickedQuantities({ key: discipline.key }))
        .children(discipline.name),
      h.span
        .class('discipline-counts')
        .children(`${plural(discipline.materials.length, 'material')} · ${plural(discipline.items.length, 'item')}`),
    )

const revisionLink = (h: H, changes: RevisionChanges) =>
  changes.codes.length === 0
    ? h.p.class('revision-link').children(`${revisionName(changes)}: no quantities changed`)
    : h.p.class('revision-link').children(
        h.button
          .attr('type', 'button')
          .class('link')
          .on('click', OverviewMessage.ClickedQuantities({ key: revisionAnchor(changes) }))
          .children(`${revisionName(changes)} changed ${changesSummary(changes)}`),
      )

export const quantitiesSummary = (h: H, facts: QuantityFacts) =>
  h.div.class('quantities-summary').children(
    facts.disciplines.length === 0
      ? h.p.class('status').children('No quantity lists (mängdbeskrivningar) with items were found.')
      : h.div.class('summary-documents').children(
          ...byDocument(facts.disciplines).map(([filename, disciplines]) =>
            h.div
              .key(filename)
              .class('summary-document')
              .children(
                h.h4.attr('title', filename).children(documentLabel(filename)),
                ...facts.revisions
                  .filter((changes) => changes.current.filename === filename)
                  .map((changes) => revisionLink(h, changes)),
                h.ul.class('discipline-links').children(...disciplines.map((d) => disciplineLink(h, d))),
              ),
          ),
        ),
    h.button
      .attr('type', 'button')
      .class('secondary', 'small', 'open-quantities')
      .on('click', OverviewMessage.ClickedQuantities({ key: null }))
      .children('Open quantities →'),
  )
