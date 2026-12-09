import { Schema } from 'effect'
import { UiSchema } from 'effect/ui'
import { PageRef } from '#domain/Citations'

export const ChatPanelMessage = UiSchema.TaggedEnum({
  UpdatedDraft: { draft: Schema.String },
  SubmittedQuestion: {},
  ClickedNewConversation: {},
  ClickedSuggestion: { question: Schema.String },
  ClickedCitation: { source: PageRef },
  TickedThinking: {},
  StartedThread: { threadId: Schema.String, question: Schema.String },
  SucceededAsk: { threadId: Schema.String },
  LoadedThread: {},
  ToggledHistory: {},
  ClickedSavedConversation: { threadId: Schema.String },
  LoadedProject: { jobId: Schema.NullOr(Schema.String) },
  LoadedSavedConversations: {},
  FailedAsk: { question: Schema.String, reason: Schema.String, threadGone: Schema.Boolean },
})
export type ChatPanelMessage = typeof ChatPanelMessage.Type

export const ChatPanelEvent = UiSchema.TaggedEnum({
  OpenedCitation: { source: PageRef },
})
