'use node'
import { v } from 'convex/values'
import { Layer } from 'effect'
import { Embeddings } from '#server/ai/Embeddings'
import { OpenAiEmbeddingModelLive } from '#server/ai/OpenAi'
import { runAction } from '#server/convex/run'
import { DocumentStore } from '#server/documents/DocumentStore'
import { Ingest } from '#server/ingest/Ingest'
import { IngestJobs } from '#server/ingest/IngestJobs'
import { PdfText } from '#server/ingest/PdfText'
import { internalAction } from './_generated/server.js'

const IngestLive = Ingest.layer.pipe(
  Layer.provide([
    DocumentStore.layer,
    IngestJobs.layer,
    PdfText.layer,
    Embeddings.layer.pipe(Layer.provide(OpenAiEmbeddingModelLive)),
  ]),
)

/** Scheduled once per file by `ingestJobs.start`. */
export const processFile = internalAction({
  args: { fileId: v.id('ingestFiles') },
  handler: (ctx, { fileId }): Promise<void> =>
    runAction(
      ctx,
      Ingest.use((ingest) => ingest.processFile(fileId)),
      IngestLive,
    ),
})
