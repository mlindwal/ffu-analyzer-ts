import { defineSchema, defineTable } from 'convex/server'
import { v } from 'convex/values'
import { citation, overviewSection, overviewStatus } from './validators.ts'

export const EMBEDDING_DIMENSIONS = 1536

export default defineSchema({
  documents: defineTable({
    jobId: v.id('ingestJobs'),
    filename: v.string(),
    kind: v.union(v.literal('section'), v.literal('changeMemo'), v.literal('other')),
    code: v.union(v.string(), v.null()),
    title: v.string(),
    revisedOn: v.union(v.string(), v.null()),
    pageCount: v.number(),
    file: v.id('_storage'),
  }).index('by_job', ['jobId']),

  pages: defineTable({
    documentId: v.id('documents'),
    page: v.number(),
    text: v.string(),
  }).index('by_document_page', ['documentId', 'page']),

  chunks: defineTable({
    jobId: v.id('ingestJobs'),
    documentId: v.id('documents'),
    page: v.number(),
    ordinal: v.number(),
    text: v.string(),
    embedding: v.array(v.float64()),
  })
    .index('by_document', ['documentId'])
    .index('by_job', ['jobId'])
    .vectorIndex('by_embedding', {
      vectorField: 'embedding',
      dimensions: EMBEDDING_DIMENSIONS,
      filterFields: ['jobId', 'documentId'],
    })
    .searchIndex('by_text', { searchField: 'text', filterFields: ['jobId', 'documentId'] }),

  threads: defineTable({ jobId: v.id('ingestJobs') }).index('by_job', ['jobId']),

  messages: defineTable({
    threadId: v.id('threads'),
    role: v.union(v.literal('user'), v.literal('assistant')),
    content: v.string(),
    citations: v.array(citation),
  }).index('by_thread', ['threadId']),

  drafts: defineTable({
    threadId: v.id('threads'),
    text: v.string(),
    activity: v.union(v.string(), v.null()),
    citations: v.array(citation),
  }).index('by_thread', ['threadId']),

  overviewSections: defineTable({
    jobId: v.id('ingestJobs'),
    section: overviewSection,
    status: overviewStatus,
    run: v.number(),
    content: v.union(v.string(), v.null()),
    dropped: v.number(),
    error: v.union(v.string(), v.null()),
  }).index('by_job', ['jobId', 'section']),

  ingestJobs: defineTable({ total: v.number() }),

  ingestFiles: defineTable({
    jobId: v.id('ingestJobs'),
    filename: v.string(),
    upload: v.id('_storage'),
    status: v.union(v.literal('queued'), v.literal('processing'), v.literal('done'), v.literal('failed')),
    error: v.union(v.string(), v.null()),
    documentId: v.union(v.id('documents'), v.null()),
  }).index('by_job', ['jobId']),
})
