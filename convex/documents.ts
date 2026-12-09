import { v } from 'convex/values'
import { runMutation, runQuery } from '#server/convex/run'
import {
  addChunks as addChunksProgram,
  addPages as addPagesProgram,
  createDocument as createDocumentProgram,
  currentJobId as currentJobIdProgram,
  deleteDocumentBatch as deleteDocumentBatchProgram,
  fileUrl as fileUrlProgram,
  findPages as findPagesProgram,
  generateUploadUrl as generateUploadUrlProgram,
  listDocuments,
  searchChunks,
} from '#server/documents/DocumentQueries'
import { listGroupTitles } from '#server/documents/GroupTitles'
import { internalMutation, internalQuery, mutation, query } from './_generated/server.js'
import { embeddedChunk, ffuDocumentRef, pageText } from './validators.ts'

export const list = query({
  args: {},
  handler: (ctx) => runQuery(ctx, listDocuments),
})

export const groupTitles = query({
  args: {},
  handler: (ctx) => runQuery(ctx, listGroupTitles),
})

export const generateUploadUrl = mutation({
  args: {},
  handler: (ctx) => runMutation(ctx, generateUploadUrlProgram),
})

export const fileUrl = query({
  args: { documentId: v.string() },
  handler: (ctx, { documentId }) => runQuery(ctx, fileUrlProgram(documentId)),
})

export const findPages = internalQuery({
  args: { documentId: v.string(), first: v.number(), last: v.number() },
  handler: (ctx, input) => runQuery(ctx, findPagesProgram(input)),
})

export const currentJobId = internalQuery({
  args: {},
  handler: (ctx) => runQuery(ctx, currentJobIdProgram),
})

export const search = internalQuery({
  args: { query: v.string(), vectorHits: v.array(v.id('chunks')), limit: v.number() },
  handler: (ctx, input) => runQuery(ctx, searchChunks(input)),
})

export const create = internalMutation({
  args: { jobId: v.id('ingestJobs'), ref: ffuDocumentRef, pageCount: v.number(), file: v.id('_storage') },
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
