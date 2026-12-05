import { Schema } from 'effect'
import { UiSchema } from 'effect/ui'
import { Html } from 'effect/ui/html'
import { PageRef } from '#domain/Citations'
import { ChatPanel } from './chat/components/ChatPanel.ts'
import { DocumentList } from './documents/components/DocumentList.ts'
import { IngestPanel } from './ingest/components/IngestPanel.ts'
import { PdfViewer } from './viewer/components/PdfViewer.ts'

export const AppMessage = UiSchema.TaggedEnum({
  OpenedSource: { source: PageRef },
  ClosedViewer: {},
})

/** Layout, plus the one piece of shared state: which page the viewer shows. Panels own everything else. */
export const App = Html.component({
  name: 'App',
  model: Schema.Struct({ viewing: Schema.NullOr(PageRef) }),
  message: AppMessage,
}).make({
  init: () => ({ viewing: null }),
  update: {
    OpenedSource: ($, { source }) => $.evolve({ viewing: source }),
    ClosedViewer: ($) => $.evolve({ viewing: null }),
  },
  view: (h, model) =>
    h.div
      .class('app', model.viewing === null ? 'no-viewer' : 'with-viewer')
      .children(
        h.header
          .class('top')
          .children(
            h.div.class('brand-mark').attr('aria-hidden', 'true').children('FFU'),
            h.div
              .class('brand')
              .children(h.h1.children('FFU Analyzer'), h.p.children('Tender documents, answered with sources')),
          ),
        h.div
          .class('sidebar')
          .children(
            IngestPanel(h, {}),
            DocumentList(h, { onEmit: { OpenedDocument: ({ source }) => AppMessage.OpenedSource({ source }) } }),
          ),
        h.main.children(
          ChatPanel(h, { onEmit: { OpenedCitation: ({ source }) => AppMessage.OpenedSource({ source }) } }),
        ),
        model.viewing !== null &&
          PdfViewer(h, { props: { source: model.viewing }, onEmit: { Closed: () => AppMessage.ClosedViewer() } }),
      ),
})
