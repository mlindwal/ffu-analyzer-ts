import { v } from 'convex/values'
import {
  addMessage as addMessageProgram,
  addQuestion as addQuestionProgram,
  deleteMessage as deleteMessageProgram,
  historyBefore as historyBeforeProgram,
  listMessages,
} from '#server/chat/ThreadQueries'
import { runMutation, runQuery } from '#server/convex/run'
import { internalMutation, internalQuery, query } from './_generated/server.js'
import { citation } from './validators.ts'

/** Messages of a thread of the current documents; null when the thread is gone. */
export const messages = query({
  args: { threadId: v.string() },
  handler: (ctx, { threadId }) => runQuery(ctx, listMessages(threadId)),
})

export const addQuestion = internalMutation({
  args: { threadId: v.union(v.string(), v.null()), content: v.string() },
  handler: (ctx, input) => runMutation(ctx, addQuestionProgram(input)),
})

export const historyBefore = internalQuery({
  args: { threadId: v.id('threads'), messageId: v.id('messages') },
  handler: (ctx, { threadId, messageId }) => runQuery(ctx, historyBeforeProgram(threadId, messageId)),
})

export const addMessage = internalMutation({
  args: {
    threadId: v.id('threads'),
    role: v.union(v.literal('user'), v.literal('assistant')),
    content: v.string(),
    citations: v.array(citation),
  },
  handler: (ctx, input) => runMutation(ctx, addMessageProgram(input)),
})

export const deleteMessage = internalMutation({
  args: { messageId: v.id('messages') },
  handler: (ctx, { messageId }) => runMutation(ctx, deleteMessageProgram(messageId)),
})
