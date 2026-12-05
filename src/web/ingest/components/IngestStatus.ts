/**
 * The sidebar's word on the current FFU, shown only when it needs attention:
 * none yet, processing (with a progress bar), or files that failed. A finished
 * FFU says nothing here; the Documents heading counts it.
 */
import { Schema } from 'effect'
import { AsyncResult } from 'effect/reactivity'
import { Component, UiSchema } from 'effect/ui'
import { Html } from 'effect/ui/html'
import type { IngestProgress } from '#domain/Document'
import { describeFailure } from '../../kit/describeFailure.ts'
import { LiveIngestProgress } from '../../queries/LiveIngestProgress.ts'

export const statusLine = (progress: IngestProgress | null): string | null => {
  if (progress === null) return 'No FFU yet. Use New project to choose its PDF files.'
  const done = progress.files.filter((f) => f.status === 'done').length
  const failed = progress.files.filter((f) => f.status === 'failed').length
  const finished = done + failed
  if (finished < progress.total) return `Processing… ${finished} of ${progress.total} files`
  return failed > 0 ? `${done} of ${progress.total} files processed, ${failed} failed` : null
}

export const IngestStatusNoDeps = Html.component({
  name: 'IngestStatus',
  model: Schema.Struct({}),
  message: UiSchema.TaggedEnum({}),
  queries: {
    progress: { query: LiveIngestProgress, args: () => ({}) },
  },
}).make({
  init: () => ({}),
  update: {},
  // A wrapper that takes no room of its own (display: contents); empty when all is well.
  view: (h) =>
    h.div.class('ingest-status').children(
      AsyncResult.match(h.queries.progress, {
        onInitial: () => null,
        onFailure: ({ cause }) =>
          h.section.class('panel', 'ingest').children(
            h.p
              .class('error')
              .attr('role', 'alert')
              .children(`Could not load progress: ${describeFailure(cause)}`),
          ),
        onSuccess: ({ value }) => {
          const line = statusLine(value)
          const failures = value?.files.filter((f) => f.status === 'failed') ?? []
          if (line === null) return null
          const finished =
            value === null ? 0 : value.files.filter((f) => f.status === 'done' || f.status === 'failed').length
          return h.section.class('panel', 'ingest').children(
            h.p.class('status').attr('role', 'status').children(line),
            value !== null &&
              finished < value.total &&
              h.progress
                .class('bar')
                .attrs({ value: `${finished}`, max: `${value.total}` })
                .attr('aria-label', 'Processing progress'),
            failures.length > 0 &&
              h.ul
                .class('error')
                .attr('role', 'alert')
                .children(
                  ...failures.map((f) => h.li.key(f.filename).children(`${f.filename}: ${f.error ?? 'failed'}`)),
                ),
          )
        },
      }),
    ),
})

export const IngestStatus = IngestStatusNoDeps.pipe(Component.provide(LiveIngestProgress.layer))
