import { Effect, Schema, Stream } from 'effect'
import { Component, Mount } from 'effect/ui'

export const ANCHOR_ATTRIBUTE = 'data-anchor'

export const AnchorFocus = Schema.Struct({ key: Schema.NullOr(Schema.String), seq: Schema.Number })
export type AnchorFocus = typeof AnchorFocus.Type

const scrollTo = (node: HTMLElement, { key }: AnchorFocus) =>
  key === null
    ? Effect.void
    : Effect.yieldNow.pipe(
        Effect.andThen(
          Effect.sync(() => {
            const target = node.querySelector(`[${ANCHOR_ATTRIBUTE}="${CSS.escape(key)}"]`)
            if (target instanceof HTMLDetailsElement) target.open = true
            target?.scrollIntoView({ block: 'start' })
          }),
        ),
      )

export const ScrollToAnchor = Mount.make(
  'ScrollToAnchor',
  { args: AnchorFocus.fields },
  (node: HTMLElement, focus, changes) =>
    Stream.runForEach(Stream.concat(Stream.make(focus), changes), (next) => scrollTo(node, next)).pipe(
      Effect.as(Component.noop),
    ),
)
