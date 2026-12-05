import { assert, describe, it } from '@effect/vitest'
import { Effect, Layer } from 'effect'
import { Embeddings } from '../ai/Embeddings.ts'
import { DocumentStore, DocumentStoreMemory, type JobId, type StorageId } from '../documents/DocumentStore.ts'
import { Ingest } from './Ingest.ts'
import { type FileId, IngestJobs, IngestJobsMemory } from './IngestJobs.ts'
import { PdfText } from './PdfText.ts'

const job = 'job-1' as JobId
const upload = 'upload-1' as StorageId
const fileId = 'file-1' as FileId
const filename = 'AF 09.1 Administrativa föreskrifter, 2025-05-20.pdf'
// PdfText.layerTest splits pages on form feeds.
const bytes = new TextEncoder().encode('AFB.31 Anbudsgivning\nAnbud senast 2025-06-02.\fAFC.1 Omfattning')

const testLayer = (file: { readonly filename: string; readonly jobId: JobId } = { filename, jobId: job }) =>
  Ingest.layer.pipe(
    Layer.provideMerge(DocumentStore.layerMemory({ uploads: [[upload, bytes]] })),
    Layer.provideMerge(IngestJobs.layerMemory([[fileId, { ...file, upload }]])),
    Layer.provide([PdfText.layerTest, Embeddings.layerTest()]),
  )

const process = (id: FileId = fileId) => Ingest.use((ingest) => ingest.processFile(id))

describe('Ingest.processFile', () => {
  it.effect('stores pages and embedded chunks with the PDF and marks the file done', () =>
    Effect.gen(function* () {
      yield* process()
      const store = yield* DocumentStoreMemory
      const jobs = yield* IngestJobsMemory

      const [doc] = store.documents
      assert.strictEqual(doc?.ref.filename, filename)
      assert.deepStrictEqual(
        doc?.pages.map((p) => p.page),
        [1, 2],
      )
      assert.deepStrictEqual(
        doc?.chunks.map((c) => [c.page, c.ordinal]),
        [
          [1, 0],
          [2, 1],
        ],
      )
      assert.isTrue(doc?.chunks.every((c) => c.embedding.length > 0))
      assert.deepStrictEqual(
        jobs.history.map(([, s]) => s),
        [
          { status: 'processing', error: null, documentId: null },
          { status: 'done', error: null, documentId: doc?.id ?? null },
        ],
      )
      // The document owns the upload now, for the viewer.
      assert.strictEqual(doc?.file, upload)
      assert.isTrue(store.uploads.has(upload))
    }).pipe(Effect.provide(testLayer())),
  )

  it.effect('records a failed extraction as data and still deletes the upload', () =>
    Effect.gen(function* () {
      yield* process()
      const store = yield* DocumentStoreMemory
      const jobs = yield* IngestJobsMemory

      assert.lengthOf(store.documents, 0)
      assert.deepStrictEqual(jobs.history.at(-1)?.[1], {
        status: 'failed',
        error: 'Could not read x.broken.pdf: Invalid PDF structure',
        documentId: null,
      })
      assert.isFalse(store.uploads.has(upload))
    }).pipe(Effect.provide(testLayer({ filename: 'x.broken.pdf', jobId: job }))),
  )

  it.effect('discards the result when the job was replaced while processing', () =>
    Effect.gen(function* () {
      yield* process()
      const store = yield* DocumentStoreMemory
      const jobs = yield* IngestJobsMemory

      assert.lengthOf(store.documents, 0)
      assert.deepStrictEqual(
        jobs.history.map(([, s]) => s.status),
        ['processing'],
      )
      assert.isFalse(store.uploads.has(upload))
    }).pipe(Effect.provide(testLayer({ filename, jobId: 'job-0' as JobId }))),
  )

  it.effect('skips a file that is no longer queued', () =>
    Effect.gen(function* () {
      yield* process('gone' as FileId)
      const jobs = yield* IngestJobsMemory
      assert.lengthOf(jobs.history, 0)
    }).pipe(Effect.provide(testLayer())),
  )
})
