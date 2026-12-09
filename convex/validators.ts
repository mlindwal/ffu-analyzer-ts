import { v } from 'convex/values'

export const ffuDocumentRef = v.object({
  filename: v.string(),
  kind: v.union(v.literal('section'), v.literal('changeMemo'), v.literal('other')),
  code: v.union(v.string(), v.null()),
  title: v.string(),
  revisedOn: v.union(v.string(), v.null()),
})

export const pageText = v.object({ page: v.number(), text: v.string() })

export const embeddedChunk = v.object({
  page: v.number(),
  ordinal: v.number(),
  text: v.string(),
  embedding: v.array(v.float64()),
})

export const ingestFileStatus = v.union(
  v.literal('queued'),
  v.literal('processing'),
  v.literal('done'),
  v.literal('failed'),
)

export const overviewSection = v.union(v.literal('project'), v.literal('timeline'), v.literal('quantities'))

export const overviewStatus = v.union(v.literal('queued'), v.literal('running'), v.literal('done'), v.literal('failed'))

export const citation = v.object({
  n: v.number(),
  documentId: v.string(),
  filename: v.string(),
  page: v.number(),
})
