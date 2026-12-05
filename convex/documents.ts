import { v } from 'convex/values'
import { runMutation, runQuery } from '#server/convex/run'
import {
  clearDocuments,
  findTextFile as findTextFileProgram,
  generateUploadUrl as generateUploadUrlProgram,
  insertDocument,
  listDocuments,
} from '#server/documents/DocumentQueries'
import { internalMutation, internalQuery, mutation, query } from './_generated/server.js'

export const list = query({
  args: {},
  handler: (ctx) => runQuery(ctx, listDocuments),
})

export const generateUploadUrl = mutation({
  args: {},
  handler: (ctx) => runMutation(ctx, generateUploadUrlProgram),
})

export const clear = mutation({
  args: {},
  handler: (ctx) => runMutation(ctx, clearDocuments),
})

export const findTextFile = internalQuery({
  args: { documentId: v.string() },
  handler: (ctx, { documentId }) => runQuery(ctx, findTextFileProgram(documentId)),
})

export const insert = internalMutation({
  args: { filename: v.string(), text: v.id('_storage') },
  handler: (ctx, doc) => runMutation(ctx, insertDocument(doc)),
})
