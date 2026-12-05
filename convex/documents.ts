import { v } from 'convex/values'
import { runMutation, runQuery } from '#server/convex/run'
import {
  addChunks as addChunksProgram,
  addPages as addPagesProgram,
  createDocument as createDocumentProgram,
  deleteDocumentBatch as deleteDocumentBatchProgram,
  findPages as findPagesProgram,
  generateUploadUrl as generateUploadUrlProgram,
  listDocuments,
} from '#server/documents/DocumentQueries'
import { internalMutation, internalQuery, mutation, query } from './_generated/server.js'
import { embeddedChunk, ffuDocumentRef, pageText } from './validators.ts'

export const list = query({
  args: {},
  handler: (ctx) => runQuery(ctx, listDocuments),
})

export const generateUploadUrl = mutation({
  args: {},
  handler: (ctx) => runMutation(ctx, generateUploadUrlProgram),
})

export const findPages = internalQuery({
  args: { documentId: v.string() },
  handler: (ctx, { documentId }) => runQuery(ctx, findPagesProgram(documentId)),
})

export const create = internalMutation({
  args: { jobId: v.id('ingestJobs'), ref: ffuDocumentRef, pageCount: v.number() },
  handler: (ctx, input) => runMutation(ctx, createDocumentProgram(input)),
})

export const addPages = internalMutation({
  args: { documentId: v.id('documents'), pages: v.array(pageText) },
  handler: (ctx, input) => runMutation(ctx, addPagesProgram(input)),
})

export const addChunks = internalMutation({
  args: { jobId: v.id('ingestJobs'), documentId: v.id('documents'), chunks: v.array(embeddedChunk) },
  handler: (ctx, input) => runMutation(ctx, addChunksProgram(input)),
})

export const deleteBatch = internalMutation({
  args: { documentId: v.id('documents') },
  handler: (ctx, { documentId }) => runMutation(ctx, deleteDocumentBatchProgram(documentId)),
})
