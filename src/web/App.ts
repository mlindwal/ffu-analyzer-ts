import { Schema } from 'effect'
import { UiSchema } from 'effect/ui'
import { Html } from 'effect/ui/html'
import { ChatPanel } from './chat/components/ChatPanel.ts'
import { IngestPanel, SourceFile } from './ingest/components/IngestPanel.ts'

/** Layout only: each panel owns its state and provides its own Layers. */
export const App = Html.component({
  name: 'App',
  props: Schema.Struct({ files: Schema.Array(SourceFile) }),
  model: Schema.Struct({}),
  message: UiSchema.TaggedEnum({}),
}).make({
  init: () => ({}),
  update: {},
  view: (h) =>
    h.main
      .class('app')
      .children(
        h.header.children(h.h1.children('FFU Analyzer')),
        IngestPanel(h, { props: { files: h.props.files } }),
        ChatPanel(h, {}),
      ),
})
