'use node'
import { v } from 'convex/values'
import { Layer } from 'effect'
import { runAction } from '#server/convex/run'
import { DocumentStore } from '#server/documents/DocumentStore'
import { Ingest } from '#server/ingest/Ingest'
import { PdfText } from '#server/ingest/PdfText'
import { action } from './_generated/server.js'

const IngestLive = Ingest.layer.pipe(Layer.provide([DocumentStore.layer, PdfText.layer]))

/** Extract text from an uploaded PDF and store it as a document. Returns the new document id. */
export const pdf = action({
  args: { filename: v.string(), storageId: v.id('_storage') },
  handler: (ctx, upload): Promise<string> =>
    runAction(
      ctx,
      Ingest.use((ingest) => ingest.pdf(upload)),
      IngestLive,
    ),
})
