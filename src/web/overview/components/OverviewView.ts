import type { Html } from 'effect/ui/html'
import type { PageRef } from '#domain/Citations'
import { parseFilename } from '#domain/FfuDocument'
import {
  type Milestone,
  type MilestonePhase,
  milestonesByPhase,
  type ProjectFacts,
  type Site,
  type SiteRole,
  type Source,
  type SourcedValue,
} from '#domain/Overview'
import { OverviewMessage } from './OverviewMessage.ts'

type H = Html.H<OverviewMessage>

export const shortName = (filename: string) => {
  const ref = parseFilename(filename)
  if (ref.kind === 'changeMemo') return ref.code === null ? ref.title : `KFU ${ref.code}`
  return ref.code ?? ref.title
}

export const pageChip = (h: H, ref: PageRef, tooltip: string) =>
  h.button
    .attr('type', 'button')
    .class('fact-source')
    .attr('title', tooltip)
    .attr('aria-label', `Open ${ref.filename} at page ${ref.page}`)
    .on('click', OverviewMessage.ClickedSource({ source: ref }))
    .children(`${shortName(ref.filename)} · p. ${ref.page}`)

export const sourceChip = (h: H, source: Source) =>
  pageChip(
    h,
    { documentId: source.documentId, filename: source.filename, page: source.page },
    `${source.filename}, page ${source.page}: “${source.quote}”`,
  )

const PROJECT_FIELDS: ReadonlyArray<readonly [string, keyof Omit<ProjectFacts, 'sites'>]> = [
  ['Project', 'projectName'],
  ['Works', 'description'],
  ['Client', 'client'],
  ['Contract form', 'contractForm'],
  ['Payment form', 'paymentForm'],
]

const factRow = (h: H, label: string, fact: SourcedValue | null) =>
  h.div
    .key(label)
    .class('fact', fact === null && 'unstated')
    .children(
      h.dt.children(label),
      h.dd.children(fact === null ? 'Not stated' : h.span.children(fact.value, ' ', sourceChip(h, fact.source))),
    )

const SITE_GROUPS: ReadonlyArray<readonly [SiteRole, string]> = [
  ['main', 'Work area'],
  ['deposit', 'Deposits and storage'],
  ['access', 'Access and roads'],
  ['other', 'Other places'],
]

const siteItem = (h: H, site: Site) =>
  h.li
    .key(`${site.role}-${site.name}`)
    .class('site')
    .children(
      h.span.class('site-name').children(site.name, ' ', sourceChip(h, site.source)),
      h.span.class('site-description').children(site.description),
    )

export const projectView = (h: H, facts: ProjectFacts) =>
  h.div.class('project-facts').children(
    h.dl.class('facts').children(...PROJECT_FIELDS.map(([label, field]) => factRow(h, label, facts[field]))),
    ...SITE_GROUPS.map(([role, label]) => {
      const sites = facts.sites.filter((site) => site.role === role)
      return (
        sites.length > 0 &&
        h.div
          .key(role)
          .class('sites')
          .children(h.h4.children(label), h.ul.children(...sites.map((site) => siteItem(h, site))))
      )
    }),
  )

const PHASE_LABEL: Record<MilestonePhase, string> = {
  tender: 'Tender',
  contract: 'Contract',
  deliverables: 'Deliverables',
}

const milestoneItem = (h: H, milestone: Milestone, index: number) =>
  h.li
    .key(`${milestone.kind}-${index}`)
    .class('milestone', milestone.date !== null && 'dated')
    .children(
      h.span.class('date').children(milestone.date ?? '—'),
      h.div
        .class('milestone-body')
        .children(
          h.span.class('milestone-label').children(milestone.label),
          h.span
            .class('rule')
            .children(
              milestone.when,
              ' ',
              sourceChip(h, milestone.source),
              milestone.changedBy !== null && h.span.class('badge').children(`Changed by ${milestone.changedBy}`),
            ),
        ),
    )

export const timelineView = (h: H, milestones: ReadonlyArray<Milestone>) =>
  milestones.length === 0
    ? h.p.class('status').children('The documents state no milestones.')
    : h.div.class('timeline').children(
        ...milestonesByPhase(milestones).map(({ phase, milestones: inPhase }) =>
          h.div
            .key(phase)
            .class('phase')
            .children(
              h.h4.children(PHASE_LABEL[phase]),
              h.ol.class('milestones').children(...inPhase.map((m, i) => milestoneItem(h, m, i))),
            ),
        ),
      )
