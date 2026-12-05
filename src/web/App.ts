import { Schema } from 'effect'
import { UiSchema } from 'effect/ui'
import { Html } from 'effect/ui/html'
import { ChatPanel } from './chat/components/ChatPanel.ts'
import { IngestPanel } from './ingest/components/IngestPanel.ts'

/** Layout only: each panel owns its state and provides its own Layers. */
export const App = Html.component({
  name: 'App',
  model: Schema.Struct({}),
  message: UiSchema.TaggedEnum({}),
}).make({
  init: () => ({}),
  update: {},
  view: (h) =>
    h.main
      .class('app')
      .children(h.header.children(h.h1.children('FFU Analyzer')), IngestPanel(h, {}), ChatPanel(h, {})),
})
