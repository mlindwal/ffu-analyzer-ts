import { Effect, Schema, Stream } from 'effect'
import { Subscription, UiSchema } from 'effect/ui'
import { Html, HtmlSubscription } from 'effect/ui/html'
import { PageRef } from '#domain/Citations'
import { ChatPanel } from './chat/components/ChatPanel.ts'
import { DocumentList } from './documents/components/DocumentList.ts'
import { IngestStatus } from './ingest/components/IngestStatus.ts'
import { NewProject } from './ingest/components/NewProject.ts'
import { PdfViewer } from './viewer/components/PdfViewer.ts'

export const AppMessage = UiSchema.TaggedEnum({
  OpenedSource: { source: PageRef },
  ClosedViewer: {},
  /** The viewer's closing animation is over; take it out. */
  FinishedClosingViewer: {},
  ChangedViewport: { narrow: Schema.Boolean },
  ToggledSidebar: {},
  ClosedSidebar: {},
})

/** Matches `--viewer-motion` in styles.css. */
const VIEWER_MOTION = '400 millis'

/** Matches the narrow layout's media query in styles.css: one column, the sidebar slides over the chat. */
export const NARROW_VIEWPORT = '(max-width: 960px)'

/** Layout, plus the shared state: which page the viewer shows and whether the sidebar is out. Panels own the rest. */
export const App = Html.component({
  name: 'App',
  model: Schema.Struct({
    viewing: Schema.NullOr(PageRef),
    /** The viewer is animating closed; it stays rendered until then. */
    closing: Schema.Boolean,
    narrow: Schema.Boolean,
    /**
     * null: the default for the viewport (open when wide, closed when narrow), left to the
     * stylesheet so a narrow page never flashes the sidebar open before the media query reports.
     */
    sidebarOpen: Schema.NullOr(Schema.Boolean),
  }),
  message: AppMessage,
}).make({
  init: () => ({ viewing: null, closing: false, narrow: false, sidebarOpen: null }),
  // Opening and closing animate the viewer's column (styles.css, `.viewer-slot`).
  update: {
    // On a narrow screen the sidebar covers the chat and the viewer: get it out of the way.
    OpenedSource: ($, { source }) =>
      $.evolve({
        viewing: source,
        closing: false,
        sidebarOpen: (open) => ($.model.narrow ? false : open),
      }),
    ClosedViewer: ($) => $.evolve({ closing: true }),
    FinishedClosingViewer: ($) => ($.model.closing ? $.evolve({ viewing: null, closing: false }) : $.model),
    // Crossing the breakpoint returns to that layout's default.
    ChangedViewport: ($, { narrow }) => (narrow === $.model.narrow ? $.model : $.evolve({ narrow, sidebarOpen: null })),
    ToggledSidebar: ($) => $.evolve({ sidebarOpen: (open) => !(open ?? !$.model.narrow) }),
    ClosedSidebar: ($) => $.evolve({ sidebarOpen: false }),
  },
  subscriptions: ({ model }) => [
    HtmlSubscription.onMediaQuery(NARROW_VIEWPORT, (narrow) => AppMessage.ChangedViewport({ narrow })),
    // On a narrow screen the sidebar and the viewer cover the chat; Escape closes the one on top.
    ...(model.narrow && model.sidebarOpen === true
      ? [HtmlSubscription.shortcuts([{ key: 'Escape', message: AppMessage.ClosedSidebar(), whileTyping: true }])]
      : model.narrow && model.viewing !== null && !model.closing
        ? [HtmlSubscription.shortcuts([{ key: 'Escape', message: AppMessage.ClosedViewer(), whileTyping: true }])]
        : []),
    ...(model.closing
      ? [
          Subscription.make(
            'closing-viewer',
            Stream.fromEffect(Effect.sleep(VIEWER_MOTION)).pipe(Stream.map(() => AppMessage.FinishedClosingViewer())),
          ),
        ]
      : []),
  ],
  view: (h, model) => {
    const sidebarShown = model.sidebarOpen ?? !model.narrow
    return h.div
      .class(
        'app',
        model.viewing !== null && !model.closing ? 'with-viewer' : 'no-viewer',
        model.sidebarOpen === null ? 'sidebar-default' : model.sidebarOpen ? 'sidebar-open' : 'sidebar-closed',
      )
      .children(
        h.header.class('top').children(
          h.button
            .attr('type', 'button')
            .class('sidebar-toggle')
            .attr('aria-label', 'Documents')
            .attr('aria-controls', 'sidebar')
            .attr('aria-expanded', sidebarShown ? 'true' : 'false')
            .attr('title', sidebarShown ? 'Hide documents' : 'Show documents')
            .on('click', AppMessage.ToggledSidebar())
            .children(h.span.class('icon').attr('aria-hidden', 'true')),
          h.div.class('brand-mark').attr('aria-hidden', 'true').children('FFU'),
          h.div
            .class('brand')
            .children(h.h1.children('FFU Analyzer'), h.p.children('Tender documents, answered with sources')),
          NewProject(h, {}),
        ),
        h.div
          .class('sidebar-slot')
          .attr('id', 'sidebar')
          // Out of view also means out of the tab order.
          .prop('inert', !sidebarShown)
          .children(
            h.div.class('sidebar').children(
              IngestStatus(h, {}),
              DocumentList(h, {
                props: {
                  openDocumentId: model.viewing !== null && !model.closing ? model.viewing.documentId : null,
                },
                onEmit: {
                  OpenedDocument: ({ source }) => AppMessage.OpenedSource({ source }),
                  ClosedDocument: () => AppMessage.ClosedViewer(),
                },
              }),
            ),
          ),
        model.narrow &&
          model.sidebarOpen === true &&
          h.div.class('backdrop').attr('aria-hidden', 'true').on('click', AppMessage.ClosedSidebar()),
        h.main
          // Covered by the viewer's sheet on a narrow screen: out of the tab order too.
          .prop('inert', model.narrow && model.viewing !== null && !model.closing)
          .children(ChatPanel(h, { onEmit: { OpenedCitation: ({ source }) => AppMessage.OpenedSource({ source }) } })),
        h.div.class('viewer-slot').children(
          model.viewing !== null &&
            PdfViewer(h, {
              props: { source: model.viewing, narrow: model.narrow },
              onEmit: { Closed: () => AppMessage.ClosedViewer() },
            }),
        ),
      )
  },
})
