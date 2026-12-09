import { Schema } from 'effect'
import { UiSchema } from 'effect/ui'
import { PageRef } from '#domain/Citations'
import { OverviewSection } from '#domain/DocumentRoles'

export const OverviewMessage = UiSchema.TaggedEnum({
  ClickedSource: { source: PageRef },
  ClickedGenerate: { sections: Schema.Array(OverviewSection) },
  SucceededGenerate: {},
  FailedGenerate: { reason: Schema.String },
})
export type OverviewMessage = typeof OverviewMessage.Type

export const OverviewEvent = UiSchema.TaggedEnum({
  OpenedSource: { source: PageRef },
})
