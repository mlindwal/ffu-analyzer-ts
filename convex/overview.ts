import { v } from 'convex/values'
import { runMutation, runQuery } from '#server/convex/run'
import {
  beginSection as beginSectionProgram,
  finishSection as finishSectionProgram,
  generateOverview,
  getOverview,
} from '#server/overview/OverviewQueries'
import { internalMutation, mutation, query } from './_generated/server.js'
import { overviewSection } from './validators.ts'

export const get = query({
  args: {},
  handler: (ctx) => runQuery(ctx, getOverview),
})

export const generate = mutation({
  args: { sections: v.array(overviewSection) },
  handler: (ctx, { sections }): Promise<void> => runMutation(ctx, generateOverview(sections)),
})

export const beginSection = internalMutation({
  args: { jobId: v.id('ingestJobs'), section: overviewSection, run: v.number() },
  handler: (ctx, input) => runMutation(ctx, beginSectionProgram(input)),
})

export const finishSection = internalMutation({
  args: {
    jobId: v.id('ingestJobs'),
    section: overviewSection,
    run: v.number(),
    status: v.union(v.literal('done'), v.literal('failed')),
    content: v.union(v.string(), v.null()),
    dropped: v.number(),
    error: v.union(v.string(), v.null()),
  },
  handler: (ctx, input) => runMutation(ctx, finishSectionProgram(input)),
})
