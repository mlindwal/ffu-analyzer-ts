import { Schema } from 'effect'
import { Citation } from './Citations.ts'

export const ChatRole = Schema.Literals(['user', 'assistant'])
export type ChatRole = typeof ChatRole.Type

export const ChatTurn = Schema.Struct({
  role: ChatRole,
  content: Schema.String,
})
export type ChatTurn = typeof ChatTurn.Type

export const ChatMessage = Schema.Struct({
  id: Schema.String,
  role: ChatRole,
  content: Schema.String,
  citations: Schema.Array(Citation),
})
export type ChatMessage = typeof ChatMessage.Type

export const AnswerDraft = Schema.Struct({
  text: Schema.String,
  activity: Schema.NullOr(Schema.String),
  citations: Schema.Array(Citation),
})
export type AnswerDraft = typeof AnswerDraft.Type

export const ThreadView = Schema.Struct({
  messages: Schema.Array(ChatMessage),
  draft: Schema.NullOr(AnswerDraft),
})
export type ThreadView = typeof ThreadView.Type
