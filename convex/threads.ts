import { v } from 'convex/values'
import {
  addMessage as addMessageProgram,
  addQuestion as addQuestionProgram,
  deleteMessage as deleteMessageProgram,
  getThread,
  historyBefore as historyBeforeProgram,
  saveDraft as saveDraftProgram,
  startThread,
} from '#server/chat/ThreadQueries'
import { runMutation, runQuery } from '#server/convex/run'
import type { Id } from './_generated/dataModel.js'
import { internalMutation, internalQuery, mutation, query } from './_generated/server.js'
import { citation } from './validators.ts'

export const get = query({
  args: { threadId: v.string() },
  handler: (ctx, { threadId }) => runQuery(ctx, getThread(threadId)),
})

export const start = mutation({
  args: {},
  handler: (ctx): Promise<Id<'threads'>> => runMutation(ctx, startThread),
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

export const saveDraft = internalMutation({
  args: {
    threadId: v.id('threads'),
    text: v.string(),
    activity: v.union(v.string(), v.null()),
    citations: v.array(citation),
  },
  handler: (ctx, { threadId, ...draft }) => runMutation(ctx, saveDraftProgram(threadId, draft)),
})

export const deleteMessage = internalMutation({
  args: { messageId: v.id('messages') },
  handler: (ctx, { messageId }) => runMutation(ctx, deleteMessageProgram(messageId)),
})
