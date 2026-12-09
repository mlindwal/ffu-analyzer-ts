import { Effect, Schema } from 'effect'
import { AsyncResult } from 'effect/reactivity'
import { Command, Component } from 'effect/ui'
import { Html } from 'effect/ui/html'
import { OverviewSection } from '#domain/DocumentRoles'
import { describeAppError } from '#domain/Errors'
import type { OverviewView } from '#domain/Overview'
import { api } from '../../../../convex/_generated/api.js'
import { Convex } from '../../backend/Convex.ts'
import { describeFailure } from '../../kit/describeFailure.ts'
import { LiveOverview } from '../../queries/LiveOverview.ts'
import { OverviewEvent, OverviewMessage } from './OverviewMessage.ts'
import { projectView, timelineView } from './OverviewView.ts'
import { quantitiesSummary } from './QuantitiesSummary.ts'

export class GenerateOverview extends Command.Service<GenerateOverview>()(
  'ffu-analyzer-ts/web/overview/components/GenerateOverview',
  { args: { sections: Schema.Array(OverviewSection) }, success: OverviewMessage },
) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const convex = yield* Convex
      return ({ sections }) =>
        convex.mutation(api.overview.generate, { sections: [...sections] }).pipe(
          Effect.match({
            onSuccess: () => OverviewMessage.SucceededGenerate(),
            onFailure: (error) => OverviewMessage.FailedGenerate({ reason: describeAppError(error) }),
          }),
        )
    }),
  )
}

type H = Html.H<OverviewMessage>

const SECTION_TITLE: Record<OverviewSection, string> = {
  project: 'Project and sites',
  timeline: 'Timeline',
  quantities: 'Quantities and materials',
}
const SECTION_READS: Record<OverviewSection, string> = {
  project: 'Reading the AF, the change memos and the first page of every document…',
  timeline: 'Reading the AF and the change memos…',
  quantities: 'Reading the quantity lists and grouping their items into materials…',
}

const droppedText = (section: OverviewSection, dropped: number) =>
  section === 'quantities'
    ? `${dropped} item ${dropped === 1 ? 'reference was' : 'references were'} ignored: not an item of that discipline, or already counted.`
    : `${dropped} ${dropped === 1 ? 'fact was' : 'facts were'} left out: the quote given for ${dropped === 1 ? 'it' : 'them'} is not on the cited page.`

const droppedNote = (h: H, section: OverviewSection, dropped: number) =>
  dropped > 0 && h.p.class('note').children(droppedText(section, dropped))

const doneBody = (h: H, view: OverviewView, section: OverviewSection) => {
  switch (section) {
    case 'project':
      return view.project.facts && projectView(h, view.project.facts)
    case 'timeline':
      return view.timeline.facts && timelineView(h, view.timeline.facts.milestones)
    case 'quantities':
      return view.quantities.facts && quantitiesSummary(h, view.quantities.facts)
  }
}

const sectionBody = (h: H, view: OverviewView, section: OverviewSection) => {
  const state = view[section]
  switch (state.status) {
    case 'missing':
      return h.p.class('status').children('Not generated yet.')
    case 'queued':
    case 'running':
      return h.p.class('status', 'working').children(SECTION_READS[section])
    case 'failed':
      return h.p
        .class('error')
        .attr('role', 'alert')
        .children(state.error ?? 'The section could not be generated.')
    case 'done':
      return doneBody(h, view, section)
  }
}

const isWorking = (view: OverviewView, section: OverviewSection) =>
  view[section].status === 'queued' || view[section].status === 'running'

const sectionCard = (h: H, view: OverviewView, section: OverviewSection, requesting: boolean) => {
  const state = view[section]
  const working = isWorking(view, section)
  return h.section
    .key(section)
    .class('overview-section', `overview-${section}`)
    .attr('aria-busy', working ? 'true' : 'false')
    .attr('aria-labelledby', `overview-${section}`)
    .children(
      h.header.children(
        h.h3.attr('id', `overview-${section}`).children(SECTION_TITLE[section]),
        state.status !== 'missing' &&
          h.button
            .attr('type', 'button')
            .class('secondary', 'small')
            .prop('disabled', working || requesting)
            .on('click', OverviewMessage.ClickedGenerate({ sections: [section] }))
            .children(state.status === 'failed' ? 'Try again' : 'Regenerate'),
      ),
      sectionBody(h, view, section),
      state.status === 'done' && droppedNote(h, section, state.dropped),
    )
}

const SECTIONS = OverviewSection.literals

const overviewBody = (h: H, view: OverviewView | null, requesting: boolean) => {
  if (view === null) return h.p.class('status').children('Upload a tender package to see its overview.')
  const missing = SECTIONS.every((section) => view[section].status === 'missing')
  return h.div.class('overview-sections').children(
    missing &&
      h.div.class('overview-start').children(
        h.p.children(
          'This project has no overview yet. It takes about a minute and reads the AF, the change memos and the quantity lists.',
        ),
        h.button
          .attr('type', 'button')
          .class('primary')
          .prop('disabled', requesting)
          .on('click', OverviewMessage.ClickedGenerate({ sections: [] }))
          .children('Generate overview'),
      ),
    ...(missing ? [] : SECTIONS.map((section) => sectionCard(h, view, section, requesting))),
  )
}

export const OverviewPanelNoDeps = Html.component({
  name: 'OverviewPanel',
  model: Schema.Struct({ requesting: Schema.Boolean, error: Schema.NullOr(Schema.String) }),
  message: OverviewMessage,
  events: OverviewEvent,
  queries: { overview: { query: LiveOverview, args: () => ({}) } },
}).make({
  init: () => ({ requesting: false, error: null }),
  update: {
    ClickedSource: ($, { source }) => $.emit(OverviewEvent.OpenedSource({ source })),
    ClickedQuantities: ($, { key }) => $.emit(OverviewEvent.OpenedQuantities({ key })),
    ClickedGenerate: ($, { sections }) =>
      $.evolve({ requesting: true, error: null }).run(GenerateOverview.make({ sections })),
    SucceededGenerate: ($) => $.evolve({ requesting: false }),
    FailedGenerate: ($, { reason }) => $.evolve({ requesting: false, error: reason }),
  },
  view: (h, model) =>
    h.div.class('panel', 'overview').children(
      h.h2.class('visually-hidden').children('Project overview'),
      model.error !== null && h.p.class('error').attr('role', 'alert').children(model.error),
      AsyncResult.match(h.queries.overview, {
        onInitial: () => h.p.class('status').children('Loading…'),
        onFailure: ({ cause }) => h.p.class('error').attr('role', 'alert').children(describeFailure(cause)),
        onSuccess: ({ value }) => overviewBody(h, value, model.requesting),
      }),
    ),
})

export const OverviewPanel = OverviewPanelNoDeps.pipe(Component.provide([LiveOverview.layer, GenerateOverview.layer]))
