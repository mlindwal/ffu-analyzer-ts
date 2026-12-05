import { Schema } from 'effect'

export const ChatRole = Schema.Literals(['user', 'assistant'])
export type ChatRole = typeof ChatRole.Type

/** One turn of a conversation, in the shape the chat endpoint accepts as history. */
export const ChatTurn = Schema.Struct({
  role: ChatRole,
  content: Schema.String,
})
export type ChatTurn = typeof ChatTurn.Type
