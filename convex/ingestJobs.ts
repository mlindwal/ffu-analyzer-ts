import { v } from 'convex/values'
import { runMutation, runQuery } from '#server/convex/run'
import {
  cleanupStale as cleanupStaleProgram,
  findFile as findFileProgram,
  progress as progressProgram,
  setFileStatus as setFileStatusProgram,
  startJob,
} from '#server/ingest/IngestQueries'
import type { Id } from './_generated/dataModel.js'
import { internalMutation, internalQuery, mutation, query } from './_generated/server.js'
import { ingestFileStatus } from './validators.ts'

/** Replace all documents with the uploaded files. Processing continues on the server. */
export const start = mutation({
  args: { files: v.array(v.object({ filename: v.string(), upload: v.id('_storage') })) },
  handler: (ctx, { files }): Promise<Id<'ingestJobs'>> => runMutation(ctx, startJob(files)),
})

export const progress = query({
  args: {},
  handler: (ctx) => runQuery(ctx, progressProgram),
})

export const findFile = internalQuery({
  args: { fileId: v.id('ingestFiles') },
  handler: (ctx, { fileId }) => runQuery(ctx, findFileProgram(fileId)),
})

export const setFileStatus = internalMutation({
  args: {
    fileId: v.id('ingestFiles'),
    status: ingestFileStatus,
    error: v.union(v.string(), v.null()),
    documentId: v.union(v.id('documents'), v.null()),
  },
  handler: (ctx, { fileId, ...patch }) => runMutation(ctx, setFileStatusProgram(fileId, patch)),
})

export const cleanupStale = internalMutation({
  args: {},
  handler: (ctx) => runMutation(ctx, cleanupStaleProgram),
})
