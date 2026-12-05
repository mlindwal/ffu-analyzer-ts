import { defineSchema, defineTable } from 'convex/server'
import { v } from 'convex/values'
import { citation } from './validators.ts'

/** Must match the embedding model's output size (src/server/ai/Embeddings.ts). */
export const EMBEDDING_DIMENSIONS = 1536

export default defineSchema({
  /**
   * One processed file. Revision metadata comes from `parseFilename` (src/domain/FfuDocument.ts).
   * Everything below is scoped to an ingest job; only the newest job's rows are visible, older jobs'
   * rows are deleted in batches (see src/server/ingest/IngestQueries.ts).
   */
  documents: defineTable({
    jobId: v.id('ingestJobs'),
    filename: v.string(),
    kind: v.union(v.literal('section'), v.literal('changeMemo'), v.literal('other')),
    code: v.union(v.string(), v.null()),
    title: v.string(),
    revisedOn: v.union(v.string(), v.null()),
    pageCount: v.number(),
    /** The original PDF, kept for the viewer; deleted with the document. */
    file: v.id('_storage'),
  }).index('by_job', ['jobId']),

  /** Extracted text per page (1-based). Pages without a text layer are stored empty. */
  pages: defineTable({
    documentId: v.id('documents'),
    page: v.number(),
    text: v.string(),
  }).index('by_document_page', ['documentId', 'page']),

  /** Retrieval units: page-bounded text with its embedding. */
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

  /** A conversation about the documents of one ingest job (removed with the job). */
  threads: defineTable({ jobId: v.id('ingestJobs') }).index('by_job', ['jobId']),

  messages: defineTable({
    threadId: v.id('threads'),
    role: v.union(v.literal('user'), v.literal('assistant')),
    content: v.string(),
    citations: v.array(citation),
  }).index('by_thread', ['threadId']),

  /** One "Process FFU" run. The newest job is the current one; starting a job replaces all documents. */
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
