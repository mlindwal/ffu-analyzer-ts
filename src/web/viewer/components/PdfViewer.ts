/**
 * Shows one page of a document with the browser's own PDF viewer (`#page=`).
 * Changing the page re-keys the frame, since a hash change alone does not
 * make every browser's viewer jump.
 */
import { Schema } from 'effect'
import { AsyncResult } from 'effect/reactivity'
import { Component, UiSchema } from 'effect/ui'
import { Html } from 'effect/ui/html'
import { PageRef } from '#domain/Citations'
import { describeFailure } from '../../kit/describeFailure.ts'
import { DocumentFileUrl } from '../../queries/DocumentFileUrl.ts'

export const PdfViewerMessage = UiSchema.TaggedEnum({ ClickedClose: {} })
export const PdfViewerEvent = UiSchema.TaggedEnum({ Closed: {} })

export const PdfViewerNoDeps = Html.component({
  name: 'PdfViewer',
  props: Schema.Struct({ source: PageRef }),
  model: Schema.Struct({}),
  message: PdfViewerMessage,
  events: PdfViewerEvent,
  queries: {
    url: { query: DocumentFileUrl, args: ({ props }) => ({ documentId: props.source.documentId }) },
  },
}).make({
  init: () => ({}),
  update: {
    ClickedClose: ($) => $.emit(PdfViewerEvent.Closed()),
  },
  view: (h) => {
    const { source } = h.props
    return h.aside
      .class('panel', 'viewer')
      .attr('aria-label', 'Document viewer')
      .children(
        h.header.children(
          h.div
            .class('viewer-title')
            .children(
              h.h2.attr('title', source.filename).children(source.filename),
              h.span.class('page-pill').children(`Page ${source.page}`),
            ),
          h.button
            .attr('type', 'button')
            .class('secondary')
            .on('click', PdfViewerMessage.ClickedClose())
            .children('Close'),
        ),
        AsyncResult.match(h.queries.url, {
          onInitial: () => h.p.class('status').children('Loading…'),
          onFailure: ({ cause }) => h.p.class('error').attr('role', 'alert').children(describeFailure(cause)),
          onSuccess: ({ value }) =>
            value === null
              ? h.p.class('status').children('This document has been replaced.')
              : h.div
                  .class('frame')
                  .children(
                    h.iframe
                      .key(`${source.documentId}:${source.page}`)
                      .attrs({ src: `${value}#page=${source.page}`, title: `${source.filename}, page ${source.page}` }),
                    h.a
                      .attrs({ href: `${value}#page=${source.page}`, target: '_blank', rel: 'noopener' })
                      .children('Open in new tab'),
                  ),
        }),
      )
  },
})

export const PdfViewer = PdfViewerNoDeps.pipe(Component.provide(DocumentFileUrl.layer))
