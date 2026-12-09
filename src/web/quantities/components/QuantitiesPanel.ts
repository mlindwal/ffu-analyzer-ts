import { Effect, Schema } from 'effect'
import { AsyncResult } from 'effect/reactivity'
import { Command, Component, UiSchema } from 'effect/ui'
import { Html } from 'effect/ui/html'
import { PageRef } from '#domain/Citations'
import { describeAppError } from '#domain/Errors'
import type { OverviewView } from '#domain/Overview'
import { api } from '../../../../convex/_generated/api.js'
import { Convex } from '../../backend/Convex.ts'
import { describeFailure } from '../../kit/describeFailure.ts'
import { LiveOverview } from '../../queries/LiveOverview.ts'
import { DisciplineFocus, ScrollToDiscipline } from '../ScrollToDiscipline.ts'
import { quantitiesView } from './QuantitiesView.ts'

export const QuantitiesMessage = UiSchema.TaggedEnum({
  ClickedSource: { source: PageRef },
  ClickedRegenerate: {},
  SucceededRegenerate: {},
  FailedRegenerate: { reason: Schema.String },
})
type QuantitiesMessage = typeof QuantitiesMessage.Type

export const QuantitiesEvent = UiSchema.TaggedEnum({
  OpenedSource: { source: PageRef },
})

export class RegenerateQuantities extends Command.Service<RegenerateQuantities>()(
  'ffu-analyzer-ts/web/quantities/components/RegenerateQuantities',
  { args: {}, success: QuantitiesMessage },
) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const convex = yield* Convex
      return () =>
        convex.mutation(api.overview.generate, { sections: ['quantities'] }).pipe(
          Effect.match({
            onSuccess: () => QuantitiesMessage.SucceededRegenerate(),
            onFailure: (error) => QuantitiesMessage.FailedRegenerate({ reason: describeAppError(error) }),
          }),
        )
    }),
  )
}

type H = Html.H<QuantitiesMessage>

const openSource = (source: PageRef) => QuantitiesMessage.ClickedSource({ source })

const body = (h: H, view: OverviewView | null) => {
  if (view === null) return h.p.class('status').children('Upload a tender package to see its quantities.')
  const state = view.quantities
  switch (state.status) {
    case 'missing':
      return h.p.class('status').children('Not generated yet.')
    case 'queued':
    case 'running':
      return h.p
        .class('status', 'working')
        .children('Reading the quantity lists and grouping their items into materials…')
    case 'failed':
      return h.p
        .class('error')
        .attr('role', 'alert')
        .children(state.error ?? 'The quantities could not be generated.')
    case 'done':
      return state.facts && quantitiesView(h, state.facts, openSource)
  }
}

const isWorking = (view: OverviewView | null) =>
  view !== null && (view.quantities.status === 'queued' || view.quantities.status === 'running')

const header = (h: H, view: OverviewView | null, requesting: boolean) =>
  h.header.class('quantities-header').children(
    h.h1.children('Quantities and materials'),
    view !== null &&
      h.button
        .attr('type', 'button')
        .class('secondary', 'small')
        .prop('disabled', isWorking(view) || requesting)
        .on('click', QuantitiesMessage.ClickedRegenerate())
        .children(view.quantities.status === 'missing' ? 'Generate' : 'Regenerate'),
  )

export const QuantitiesPanelNoDeps = Html.component({
  name: 'QuantitiesPanel',
  props: Schema.Struct({ focus: DisciplineFocus }),
  model: Schema.Struct({ requesting: Schema.Boolean, error: Schema.NullOr(Schema.String) }),
  message: QuantitiesMessage,
  events: QuantitiesEvent,
  queries: { overview: { query: LiveOverview, args: () => ({}) } },
}).make({
  init: () => ({ requesting: false, error: null }),
  update: {
    ClickedSource: ($, { source }) => $.emit(QuantitiesEvent.OpenedSource({ source })),
    ClickedRegenerate: ($) => $.evolve({ requesting: true, error: null }).run(RegenerateQuantities.make({})),
    SucceededRegenerate: ($) => $.evolve({ requesting: false }),
    FailedRegenerate: ($, { reason }) => $.evolve({ requesting: false, error: reason }),
  },
  view: (h, model) => {
    const view = AsyncResult.isSuccess(h.queries.overview) ? h.queries.overview.value : null
    return h.div
      .class('panel', 'quantities')
      .onMount(ScrollToDiscipline(h.props.focus))
      .children(
        header(h, view, model.requesting),
        model.error !== null && h.p.class('error').attr('role', 'alert').children(model.error),
        AsyncResult.match(h.queries.overview, {
          onInitial: () => h.p.class('status').children('Loading…'),
          onFailure: ({ cause }) => h.p.class('error').attr('role', 'alert').children(describeFailure(cause)),
          onSuccess: ({ value }) => body(h, value),
        }),
        view !== null &&
          view.quantities.status === 'done' &&
          view.quantities.dropped > 0 &&
          h.p
            .class('note')
            .children(
              `${view.quantities.dropped} item references were ignored: not an item of that discipline, or already counted.`,
            ),
      )
  },
})

export const QuantitiesPanel = QuantitiesPanelNoDeps.pipe(
  Component.provide([LiveOverview.layer, RegenerateQuantities.layer]),
)
