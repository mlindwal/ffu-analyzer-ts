import { Schema } from 'effect'
import { Citation } from './Citations.ts'

export const ChatRole = Schema.Literals(['user', 'assistant'])
export type ChatRole = typeof ChatRole.Type

/** One turn of a conversation, in the shape the chat endpoint accepts as history. */
export const ChatTurn = Schema.Struct({
  role: ChatRole,
  content: Schema.String,
})
export type ChatTurn = typeof ChatTurn.Type

/** A stored message of a thread, as the browser shows it. */
export const ChatMessage = Schema.Struct({
  id: Schema.String,
  role: ChatRole,
  content: Schema.String,
  citations: Schema.Array(Citation),
})
export type ChatMessage = typeof ChatMessage.Type
