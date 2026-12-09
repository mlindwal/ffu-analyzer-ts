import { Effect, Schema, Stream } from 'effect'
import { Component, Mount } from 'effect/ui'
import { DISCIPLINE_ATTRIBUTE } from './components/QuantitiesView.ts'

export const DisciplineFocus = Schema.Struct({ key: Schema.NullOr(Schema.String), seq: Schema.Number })
export type DisciplineFocus = typeof DisciplineFocus.Type

const scrollTo = (node: HTMLElement, { key }: DisciplineFocus) =>
  key === null
    ? Effect.void
    : Effect.yieldNow.pipe(
        Effect.andThen(
          Effect.sync(() =>
            node.querySelector(`[${DISCIPLINE_ATTRIBUTE}="${CSS.escape(key)}"]`)?.scrollIntoView({ block: 'start' }),
          ),
        ),
      )

export const ScrollToDiscipline = Mount.make(
  'ScrollToDiscipline',
  { args: DisciplineFocus.fields },
  (node: HTMLElement, focus, changes) =>
    Stream.runForEach(Stream.concat(Stream.make(focus), changes), (next) => scrollTo(node, next)).pipe(
      Effect.as(Component.noop),
    ),
)
