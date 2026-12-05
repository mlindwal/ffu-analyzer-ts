import { assert, describe, it } from '@effect/vitest'
import { Effect, Layer } from 'effect'
import { PdfExtractionError, UploadNotFound } from '#domain/Errors'
import { DocumentStore, DocumentStoreMemory, type StorageId } from '../documents/DocumentStore.ts'
import { Ingest } from './Ingest.ts'
import { PdfText } from './PdfText.ts'

const upload = 'upload-1' as StorageId
const bytes = new TextEncoder().encode('Mängdbeskrivning: 120 m schakt')

const testLayer = Ingest.layer.pipe(
  Layer.provideMerge(DocumentStore.layerMemory({ uploads: [[upload, bytes]] })),
  Layer.provide(PdfText.layerTest),
)

describe('Ingest.pdf', () => {
  it.effect('stores the extracted text and deletes the upload', () =>
    Effect.gen(function* () {
      const id = yield* Ingest.use((ingest) => ingest.pdf({ filename: '10.1 Mängd.pdf', storageId: upload }))
      const memory = yield* DocumentStoreMemory

      assert.deepStrictEqual(memory.documents, [
        { id, filename: '10.1 Mängd.pdf', text: 'Mängdbeskrivning: 120 m schakt' },
      ])
      assert.isFalse(memory.uploads.has(upload))
    }).pipe(Effect.provide(testLayer)),
  )

  it.effect('deletes the upload even when extraction fails', () =>
    Effect.gen(function* () {
      const error = yield* Effect.flip(
        Ingest.use((ingest) => ingest.pdf({ filename: 'x.broken.pdf', storageId: upload })),
      )
      const memory = yield* DocumentStoreMemory

      assert.deepStrictEqual(
        error,
        new PdfExtractionError({ filename: 'x.broken.pdf', message: 'Invalid PDF structure' }),
      )
      assert.lengthOf(memory.documents, 0)
      assert.isFalse(memory.uploads.has(upload))
    }).pipe(Effect.provide(testLayer)),
  )

  it.effect('fails with UploadNotFound for an unknown upload', () =>
    Effect.gen(function* () {
      const missing = 'gone' as StorageId
      const error = yield* Effect.flip(Ingest.use((ingest) => ingest.pdf({ filename: 'a.pdf', storageId: missing })))
      assert.deepStrictEqual(error, new UploadNotFound({ storageId: missing }))
    }).pipe(Effect.provide(testLayer)),
  )
})
