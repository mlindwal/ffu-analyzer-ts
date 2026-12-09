import { Schema } from 'effect'
import { pageKey } from './Citations.ts'

export const Source = Schema.Struct({
  documentId: Schema.String,
  filename: Schema.String,
  page: Schema.Int,
  quote: Schema.String,
})
export type Source = typeof Source.Type

export const SourcedValue = Schema.Struct({ value: Schema.String, source: Source })
export type SourcedValue = typeof SourcedValue.Type

export const SiteRole = Schema.Literals(['main', 'deposit', 'access', 'other'])
export type SiteRole = typeof SiteRole.Type

export const Site = Schema.Struct({ name: Schema.String, role: SiteRole, description: Schema.String, source: Source })
export type Site = typeof Site.Type

export const ProjectFacts = Schema.Struct({
  projectName: Schema.NullOr(SourcedValue),
  description: Schema.NullOr(SourcedValue),
  client: Schema.NullOr(SourcedValue),
  contractForm: Schema.NullOr(SourcedValue),
  paymentForm: Schema.NullOr(SourcedValue),
  sites: Schema.Array(Site),
})
export type ProjectFacts = typeof ProjectFacts.Type

export const MilestoneKind = Schema.Literals([
  'questionsDeadline',
  'bidDeadline',
  'bidValidity',
  'start',
  'partialDeadline',
  'completion',
  'finalInspection',
  'warranty',
  'other',
])
export type MilestoneKind = typeof MilestoneKind.Type

export const Milestone = Schema.Struct({
  kind: MilestoneKind,
  label: Schema.String,
  date: Schema.NullOr(Schema.String),
  when: Schema.String,
  changedBy: Schema.NullOr(Schema.String),
  source: Source,
})
export type Milestone = typeof Milestone.Type

export const TimelineFacts = Schema.Struct({ milestones: Schema.Array(Milestone) })
export type TimelineFacts = typeof TimelineFacts.Type

export const KEY_MILESTONES: ReadonlyArray<MilestoneKind> = ['bidDeadline', 'start', 'completion', 'warranty']

export const SectionStatus = Schema.Literals(['missing', 'queued', 'running', 'done', 'failed'])
export type SectionStatus = typeof SectionStatus.Type

const sectionState = <S extends Schema.Top>(facts: S) =>
  Schema.Struct({
    status: SectionStatus,
    error: Schema.NullOr(Schema.String),
    dropped: Schema.Number,
    facts: Schema.NullOr(facts),
  })

export const OverviewView = Schema.Struct({
  jobId: Schema.String,
  project: sectionState(ProjectFacts),
  timeline: sectionState(TimelineFacts),
})
export type OverviewView = typeof OverviewView.Type

export interface PageText {
  readonly filename: string
  readonly text: string
}

export const MIN_QUOTE_LENGTH = 4

const normalize = (text: string) =>
  text
    .normalize('NFC')
    .toLowerCase()
    .replace(/[‐-―−]/g, '-')
    .replace(/["'‘’“”«»]/g, '')
    .replace(/\s+/g, ' ')
    .trim()

export const verifySource = (source: Source, pages: ReadonlyMap<string, PageText>): Source | null => {
  const page = pages.get(pageKey(source.documentId, source.page))
  const quote = normalize(source.quote)
  if (page === undefined || quote.length < MIN_QUOTE_LENGTH || !normalize(page.text).includes(quote)) return null
  return { ...source, filename: page.filename }
}

export interface Verified<A> {
  readonly facts: A
  readonly dropped: number
}

const keepVerified = <A extends { readonly source: Source }>(
  items: ReadonlyArray<A>,
  pages: ReadonlyMap<string, PageText>,
): Verified<Array<A>> => {
  const kept = items.flatMap((item) => {
    const source = verifySource(item.source, pages)
    return source === null ? [] : [{ ...item, source }]
  })
  return { facts: kept, dropped: items.length - kept.length }
}

const verifyValue = (
  value: SourcedValue | null,
  pages: ReadonlyMap<string, PageText>,
): { readonly value: SourcedValue | null; readonly dropped: number } => {
  if (value === null) return { value: null, dropped: 0 }
  const source = verifySource(value.source, pages)
  return source === null ? { value: null, dropped: 1 } : { value: { ...value, source }, dropped: 0 }
}

export const verifyProject = (facts: ProjectFacts, pages: ReadonlyMap<string, PageText>): Verified<ProjectFacts> => {
  const projectName = verifyValue(facts.projectName, pages)
  const description = verifyValue(facts.description, pages)
  const client = verifyValue(facts.client, pages)
  const contractForm = verifyValue(facts.contractForm, pages)
  const paymentForm = verifyValue(facts.paymentForm, pages)
  const sites = keepVerified(facts.sites, pages)
  const values = [projectName, description, client, contractForm, paymentForm]
  return {
    facts: {
      projectName: projectName.value,
      description: description.value,
      client: client.value,
      contractForm: contractForm.value,
      paymentForm: paymentForm.value,
      sites: sites.facts,
    },
    dropped: values.reduce((total, checked) => total + checked.dropped, sites.dropped),
  }
}

const DATE = /^\d{4}-\d{2}(-\d{2})?$/

export const verifyTimeline = (facts: TimelineFacts, pages: ReadonlyMap<string, PageText>): Verified<TimelineFacts> => {
  const kept = keepVerified(facts.milestones, pages)
  const milestones = kept.facts.map((m) => (m.date !== null && !DATE.test(m.date) ? { ...m, date: null } : m))
  return { facts: { milestones: orderMilestones(milestones) }, dropped: kept.dropped }
}

const KIND_ORDER = new Map(MilestoneKind.literals.map((kind, i) => [kind, i]))

export const orderMilestones = (milestones: ReadonlyArray<Milestone>): Array<Milestone> =>
  [...milestones].sort(
    (a, b) =>
      (KIND_ORDER.get(a.kind) ?? 0) - (KIND_ORDER.get(b.kind) ?? 0) || (a.date ?? '').localeCompare(b.date ?? ''),
  )

export const missingKeyMilestones = (milestones: ReadonlyArray<Milestone>): Array<MilestoneKind> =>
  KEY_MILESTONES.filter((kind) => !milestones.some((m) => m.kind === kind))

export const MilestonePhase = Schema.Literals(['tender', 'contract', 'deliverables'])
export type MilestonePhase = typeof MilestonePhase.Type

const PHASE_OF: Record<MilestoneKind, MilestonePhase> = {
  questionsDeadline: 'tender',
  bidDeadline: 'tender',
  bidValidity: 'tender',
  start: 'contract',
  partialDeadline: 'contract',
  completion: 'contract',
  finalInspection: 'contract',
  warranty: 'contract',
  other: 'deliverables',
}

export const milestonesByPhase = (
  milestones: ReadonlyArray<Milestone>,
): ReadonlyArray<{ readonly phase: MilestonePhase; readonly milestones: ReadonlyArray<Milestone> }> =>
  MilestonePhase.literals
    .map((phase) => ({ phase, milestones: milestones.filter((m) => PHASE_OF[m.kind] === phase) }))
    .filter((group) => group.milestones.length > 0)

export const factCount = (view: OverviewView): number =>
  (view.timeline.facts?.milestones.length ?? 0) +
  (view.project.facts === null
    ? 0
    : view.project.facts.sites.length +
      [
        view.project.facts.projectName,
        view.project.facts.description,
        view.project.facts.client,
        view.project.facts.contractForm,
        view.project.facts.paymentForm,
      ].filter((value) => value !== null).length)
