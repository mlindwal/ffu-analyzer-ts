/**
 * Shows one page of a document. Wide screens use the browser's own PDF viewer
 * (`#page=`, with its search and zoom); narrow ones draw the pages at the
 * screen's width (`../PdfPages.ts`), since phone browsers show a framed PDF at
 * its printed size or not at all. Changing the page re-keys the frame or the
 * pages, since a hash change alone does not make every browser's viewer jump.
 */
import { Schema } from 'effect'
import { AsyncResult } from 'effect/reactivity'
import { Component, Mount, UiSchema } from 'effect/ui'
import { Html } from 'effect/ui/html'
import { PageRef } from '#domain/Citations'
import { describeFailure } from '../../kit/describeFailure.ts'
import { DocumentFileUrl } from '../../queries/DocumentFileUrl.ts'
import { PdfPages } from '../PdfPages.ts'

export const PdfViewerMessage = UiSchema.TaggedEnum({
  ClickedClose: {},
  ShowedPdfPages: { key: Schema.String },
  FailedPdfPages: { key: Schema.String, reason: Schema.String },
})
export const PdfViewerEvent = UiSchema.TaggedEnum({ Closed: {} })

export const PdfViewerNoDeps = Html.component({
  name: 'PdfViewer',
  props: Schema.Struct({ source: PageRef, narrow: Schema.Boolean }),
  /** How the drawn pages fared, for the document and page in `key` (`documentId:page`). */
  model: Schema.Struct({
    pages: Schema.NullOr(Schema.Struct({ key: Schema.String, failed: Schema.NullOr(Schema.String) })),
  }),
  message: PdfViewerMessage,
  events: PdfViewerEvent,
  queries: {
    url: { query: DocumentFileUrl, args: ({ props }) => ({ documentId: props.source.documentId }) },
  },
}).make({
  init: () => ({ pages: null }),
  update: {
    ClickedClose: ($) => $.emit(PdfViewerEvent.Closed()),
    ShowedPdfPages: ($, { key }) => $.evolve({ pages: { key, failed: null } }),
    FailedPdfPages: ($, { key, reason }) => $.evolve({ pages: { key, failed: reason } }),
  },
  view: (h, model) => {
    const { source, narrow } = h.props
    const key = `${source.documentId}:${source.page}`
    const pages = model.pages?.key === key ? model.pages : null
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
              : h.div.class('frame').children(
                  narrow
                    ? h.div.class('pdf-stack').children(
                        pages === null && h.p.class('status', 'pdf-note').children('Loading…'),
                        pages?.failed != null &&
                          h.p
                            .class('error', 'pdf-note')
                            .attr('role', 'alert')
                            .children(`Could not show the PDF here (${pages.failed}). Open it in a new tab instead.`),
                        h.div
                          .key(key)
                          .class('pdf-pages')
                          .attr('role', 'document')
                          .attr('aria-label', `${source.filename}, opened at page ${source.page}`)
                          .onMount(
                            PdfPages({ url: value, page: source.page }).pipe(
                              Mount.map((status) =>
                                status._tag === 'Shown'
                                  ? PdfViewerMessage.ShowedPdfPages({ key })
                                  : PdfViewerMessage.FailedPdfPages({ key, reason: status.reason }),
                              ),
                            ),
                          ),
                      )
                    : h.iframe.key(key).attrs({
                        src: `${value}#page=${source.page}`,
                        title: `${source.filename}, page ${source.page}`,
                      }),
                  h.a
                    .attrs({ href: `${value}#page=${source.page}`, target: '_blank', rel: 'noopener' })
                    .children('Open in new tab'),
                ),
        }),
      )
  },
})

export const PdfViewer = PdfViewerNoDeps.pipe(Component.provide(DocumentFileUrl.layer))
