import { Context, Effect, Layer } from 'effect'
import type { PdfExtractionError, UploadNotFound } from '#domain/Errors'
import { DocumentStore, type StorageId } from '../documents/DocumentStore.ts'
import { PdfText } from './PdfText.ts'

/** Turns an uploaded file into a stored document with extracted text. */
export class Ingest extends Context.Service<
  Ingest,
  {
    /** Extract and store an uploaded PDF. The upload is deleted afterwards, whether or not this succeeds. */
    pdf(upload: {
      readonly filename: string
      readonly storageId: StorageId
    }): Effect.Effect<string, UploadNotFound | PdfExtractionError>
  }
>()('ffu-analyzer-ts/server/ingest/Ingest') {
  static readonly layer: Layer.Layer<Ingest, never, DocumentStore | PdfText> = Layer.effect(
    Ingest,
    Effect.gen(function* () {
      const store = yield* DocumentStore
      const pdfText = yield* PdfText

      return Ingest.of({
        pdf: Effect.fn('Ingest.pdf')(
          function* ({ filename, storageId }) {
            const bytes = yield* store.readUpload(storageId)
            const text = yield* pdfText.extract({ filename, bytes })
            const documentId = yield* store.save({ filename, text })
            yield* Effect.logInfo(`Processed ${filename}`)
            return documentId
          },
          (effect, { storageId }) => Effect.ensuring(effect, store.deleteUpload(storageId)),
        ),
      })
    }),
  )
}
