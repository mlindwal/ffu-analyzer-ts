import { Effect, Schema, Stream } from 'effect'
import { Subscription, UiSchema } from 'effect/ui'
import { Html } from 'effect/ui/html'
import { PageRef } from '#domain/Citations'
import { ChatPanel } from './chat/components/ChatPanel.ts'
import { DocumentList } from './documents/components/DocumentList.ts'
import { IngestPanel } from './ingest/components/IngestPanel.ts'
import { PdfViewer } from './viewer/components/PdfViewer.ts'

export const AppMessage = UiSchema.TaggedEnum({
  OpenedSource: { source: PageRef },
  ClosedViewer: {},
  /** The viewer's closing animation is over; take it out. */
  FinishedClosingViewer: {},
})

/** Matches `--viewer-motion` in styles.css. */
const VIEWER_MOTION = '400 millis'

/** Layout, plus the one piece of shared state: which page the viewer shows. Panels own everything else. */
export const App = Html.component({
  name: 'App',
  model: Schema.Struct({
    viewing: Schema.NullOr(PageRef),
    /** The viewer is animating closed; it stays rendered until then. */
    closing: Schema.Boolean,
  }),
  message: AppMessage,
}).make({
  init: () => ({ viewing: null, closing: false }),
  // Opening and closing animate the viewer's column (styles.css, `.viewer-slot`).
  update: {
    OpenedSource: ($, { source }) => $.evolve({ viewing: source, closing: false }),
    ClosedViewer: ($) => $.evolve({ closing: true }),
    FinishedClosingViewer: ($) => ($.model.closing ? $.evolve({ viewing: null, closing: false }) : $.model),
  },
  subscriptions: ({ model }) =>
    model.closing
      ? [
          Subscription.make(
            'closing-viewer',
            Stream.fromEffect(Effect.sleep(VIEWER_MOTION)).pipe(Stream.map(() => AppMessage.FinishedClosingViewer())),
          ),
        ]
      : [],
  view: (h, model) =>
    h.div
      .class('app', model.viewing !== null && !model.closing ? 'with-viewer' : 'no-viewer')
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
        h.div
          .class('viewer-slot')
          .children(
            model.viewing !== null &&
              PdfViewer(h, { props: { source: model.viewing }, onEmit: { Closed: () => AppMessage.ClosedViewer() } }),
          ),
      ),
})
