import { Effect, Schema, Stream } from 'effect'
import { Subscription, UiSchema } from 'effect/ui'
import { Html, HtmlSubscription } from 'effect/ui/html'
import { makeTabs } from 'effect/ui/kit'
import { PageRef } from '#domain/Citations'
import { ChatPanel } from './chat/components/ChatPanel.ts'
import { DocumentList } from './documents/components/DocumentList.ts'
import { IngestStatus } from './ingest/components/IngestStatus.ts'
import { NewProject } from './ingest/components/NewProject.ts'
import { OverviewPanel } from './overview/components/OverviewPanel.ts'
import { QuantitiesPanel } from './quantities/components/QuantitiesPanel.ts'
import { DisciplineFocus } from './quantities/ScrollToDiscipline.ts'
import { PdfViewer } from './viewer/components/PdfViewer.ts'

export const MainTab = Schema.Literals(['overview', 'quantities', 'conversation'])
export type MainTab = typeof MainTab.Type

export const AppMessage = UiSchema.TaggedEnum({
  OpenedSource: { source: PageRef },
  ClosedViewer: {},
  FinishedClosingViewer: {},
  ChangedViewport: { narrow: Schema.Boolean },
  ToggledSidebar: {},
  ClosedSidebar: {},
  SelectedTab: { tab: MainTab },
  OpenedQuantities: { key: Schema.NullOr(Schema.String) },
})

const MainTabs = makeTabs({ value: MainTab })
const TAB_LABEL: Record<MainTab, string> = {
  overview: 'Overview',
  quantities: 'Quantities',
  conversation: 'Conversation',
}
const tabs = MainTab.literals.map((value) => ({ value, keepMounted: true }))

const VIEWER_MOTION = '400 millis'

export const NARROW_VIEWPORT = '(max-width: 960px)'

interface Layers {
  readonly narrow: boolean
  readonly sidebarOpen: boolean | null
  readonly viewing: PageRef | null
  readonly closing: boolean
}

const escapeClosing = (message: typeof AppMessage.Type) => [
  HtmlSubscription.shortcuts([{ key: 'Escape', message, whileTyping: true }]),
]

const escapeClosesTopLayer = (layers: Layers) => {
  if (!layers.narrow) return []
  if (layers.sidebarOpen === true) return escapeClosing(AppMessage.ClosedSidebar())
  if (layers.viewing !== null && !layers.closing) return escapeClosing(AppMessage.ClosedViewer())
  return []
}

const sidebarClass = (sidebarOpen: boolean | null) => {
  if (sidebarOpen === null) return 'sidebar-default'
  return sidebarOpen ? 'sidebar-open' : 'sidebar-closed'
}

const mainTabs = (h: Html.H<typeof AppMessage.Type>, tab: MainTab, focus: DisciplineFocus) =>
  MainTabs(h, {
    props: { value: tab, tabs },
    onEmit: { Selected: ({ value }) => AppMessage.SelectedTab({ tab: value }) },
    view: (parts) =>
      parts.root(h.div.class('main-tabs')).children(
        parts
          .list(h.div.class('tab-list').attr('aria-label', 'Project views'))
          .children(
            ...tabs.map(({ value }) =>
              parts.tab({ element: h.button.key(value).class('tab'), value }).children(TAB_LABEL[value]),
            ),
          ),
        parts.panel({ element: h.div.key('overview').class('tab-panel'), value: 'overview' })?.children(
          OverviewPanel(h, {
            onEmit: {
              OpenedSource: ({ source }) => AppMessage.OpenedSource({ source }),
              OpenedQuantities: ({ key }) => AppMessage.OpenedQuantities({ key }),
            },
          }),
        ),
        parts.panel({ element: h.div.key('quantities').class('tab-panel'), value: 'quantities' })?.children(
          QuantitiesPanel(h, {
            props: { focus },
            onEmit: { OpenedSource: ({ source }) => AppMessage.OpenedSource({ source }) },
          }),
        ),
        parts.panel({ element: h.div.key('conversation').class('tab-panel'), value: 'conversation' })?.children(
          ChatPanel(h, {
            onEmit: { OpenedCitation: ({ source }) => AppMessage.OpenedSource({ source }) },
          }),
        ),
      ),
  })

export const App = Html.component({
  name: 'App',
  model: Schema.Struct({
    viewing: Schema.NullOr(PageRef),
    closing: Schema.Boolean,
    narrow: Schema.Boolean,
    sidebarOpen: Schema.NullOr(Schema.Boolean),
    tab: MainTab,
    focus: DisciplineFocus,
  }),
  message: AppMessage,
}).make({
  init: () => ({
    viewing: null,
    closing: false,
    narrow: false,
    sidebarOpen: null,
    tab: 'overview' as const,
    focus: { key: null, seq: 0 },
  }),
  update: {
    OpenedSource: ($, { source }) =>
      $.evolve({
        viewing: source,
        closing: false,
        sidebarOpen: (open) => ($.model.narrow ? false : open),
      }),
    ClosedViewer: ($) => $.evolve({ closing: true }),
    FinishedClosingViewer: ($) => ($.model.closing ? $.evolve({ viewing: null, closing: false }) : $.model),
    ChangedViewport: ($, { narrow }) => (narrow === $.model.narrow ? $.model : $.evolve({ narrow, sidebarOpen: null })),
    ToggledSidebar: ($) => $.evolve({ sidebarOpen: (open) => !(open ?? !$.model.narrow) }),
    ClosedSidebar: ($) => $.evolve({ sidebarOpen: false }),
    SelectedTab: ($, { tab }) => $.evolve({ tab }),
    OpenedQuantities: ($, { key }) => $.evolve({ tab: 'quantities', focus: ({ seq }) => ({ key, seq: seq + 1 }) }),
  },
  subscriptions: ({ model }) => [
    HtmlSubscription.onMediaQuery(NARROW_VIEWPORT, (narrow) => AppMessage.ChangedViewport({ narrow })),
    ...escapeClosesTopLayer(model),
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
        sidebarClass(model.sidebarOpen),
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
          .prop('inert', model.narrow && model.viewing !== null && !model.closing)
          .children(mainTabs(h, model.tab, model.focus)),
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
