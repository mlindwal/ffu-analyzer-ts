/**
 * Documents and uploads as seen from a Convex action.
 *
 * Actions have no database access of their own, so the live Layer goes
 * through internal Convex functions (`convex/documents.ts`) and file storage.
 * Writes are batched to stay well inside Convex's per-mutation limits.
 */

import { Context, Effect, Layer, Option } from 'effect'
import type { Chunk, PageText } from '#domain/Chunking'
import type { DocumentSummary } from '#domain/Document'
import { DocumentNotFound, UploadNotFound } from '#domain/Errors'
import { type FfuDocumentRef, latestRevisions, parseFilename } from '#domain/FfuDocument'
import { api, internal } from '../../../convex/_generated/api.js'
import type { Id } from '../../../convex/_generated/dataModel.js'
import type { Vector } from '../ai/Embeddings.ts'
import { ActionCtx } from '../convex/ConvexCtx.ts'
import { withWriteRetry } from '../convex/writeRetry.ts'

export type StorageId = Id<'_storage'>
export type JobId = Id<'ingestJobs'>
export type EmbeddedChunk = Chunk & { readonly embedding: Vector }

export interface NewDocument {
  readonly jobId: JobId
  /** The uploaded PDF; the document owns it once saved. */
  readonly file: StorageId
  readonly ref: FfuDocumentRef
  readonly pages: ReadonlyArray<PageText>
  readonly chunks: ReadonlyArray<EmbeddedChunk>
}

const PAGE_BATCH = 50
/** ~12 KB of embedding per chunk: small batches keep each mutation well under the write rate. */
const CHUNK_BATCH = 20

export interface PageRange {
  readonly documentId: string
  readonly first: number
  readonly last: number
}

export interface DocumentPages {
  readonly filename: string
  readonly pageCount: number
  readonly pages: ReadonlyArray<PageText>
}

const batchesOf = <A>(items: ReadonlyArray<A>, size: number): Array<ReadonlyArray<A>> =>
  Array.from({ length: Math.ceil(items.length / size) }, (_, i) => items.slice(i * size, (i + 1) * size))

export class DocumentStore extends Context.Service<
  DocumentStore,
  {
    readonly list: Effect.Effect<ReadonlyArray<DocumentSummary>>
    /** Pages `first..last` of a document. `documentId` is untrusted (it may come from the model). */
    readPages(range: PageRange): Effect.Effect<DocumentPages, DocumentNotFound>
    readUpload(storageId: StorageId): Effect.Effect<Uint8Array, UploadNotFound>
    deleteUpload(storageId: StorageId): Effect.Effect<void>
    /**
     * Store a processed document with its pages and embedded chunks; it takes ownership of `file`.
     * Returns None when the job was replaced meanwhile (nothing is kept). A failure part-way
     * removes what was written.
     */
    save(document: NewDocument): Effect.Effect<Option.Option<Id<'documents'>>>
  }
>()('ffu-analyzer-ts/server/documents/DocumentStore') {
  static readonly layer: Layer.Layer<DocumentStore, never, ActionCtx> = Layer.effect(
    DocumentStore,
    Effect.gen(function* () {
      const ctx = yield* ActionCtx

      const removeDocument = (documentId: Id<'documents'>) =>
        withWriteRetry((): Promise<boolean> => ctx.runMutation(internal.documents.deleteBatch, { documentId })).pipe(
          Effect.repeat({ until: (done) => done }),
          Effect.asVoid,
        )

      const writeContent = (documentId: Id<'documents'>, { jobId, pages, chunks }: NewDocument) =>
        Effect.gen(function* () {
          for (const batch of batchesOf(pages, PAGE_BATCH)) {
            const ok = yield* withWriteRetry(
              (): Promise<boolean> => ctx.runMutation(internal.documents.addPages, { documentId, pages: [...batch] }),
            )
            if (!ok) return false
          }
          for (const batch of batchesOf(chunks, CHUNK_BATCH)) {
            const ok = yield* withWriteRetry(
              (): Promise<boolean> =>
                ctx.runMutation(internal.documents.addChunks, {
                  jobId,
                  documentId,
                  chunks: batch.map((chunk) => ({ ...chunk, embedding: [...chunk.embedding] })),
                }),
            )
            if (!ok) return false
          }
          return true
        })

      return DocumentStore.of({
        list: Effect.promise((): Promise<ReadonlyArray<DocumentSummary>> => ctx.runQuery(api.documents.list, {})),

        readPages: Effect.fn('DocumentStore.readPages')(function* (range) {
          const found = yield* Effect.promise(
            (): Promise<DocumentPages | null> => ctx.runQuery(internal.documents.findPages, { ...range }),
          )
          if (found === null) return yield* new DocumentNotFound({ documentId: range.documentId })
          return found
        }),

        readUpload: Effect.fn('DocumentStore.readUpload')(function* (storageId) {
          const blob = yield* Effect.promise(() => ctx.storage.get(storageId))
          if (blob === null) return yield* new UploadNotFound({ storageId })
          return new Uint8Array(yield* Effect.promise(() => blob.arrayBuffer()))
        }),

        deleteUpload: (storageId) => Effect.promise(() => ctx.storage.delete(storageId)),

        save: Effect.fn('DocumentStore.save')(function* (document) {
          const documentId = yield* withWriteRetry(
            (): Promise<Id<'documents'> | null> =>
              ctx.runMutation(internal.documents.create, {
                jobId: document.jobId,
                ref: document.ref,
                pageCount: document.pages.length,
                file: document.file,
              }),
          )
          if (documentId === null) return Option.none()
          const complete = yield* writeContent(documentId, document).pipe(
            Effect.onError(() => removeDocument(documentId)),
          )
          if (complete) return Option.some(documentId)
          yield* removeDocument(documentId)
          return Option.none()
        }),
      })
    }),
  )

  /** In-memory store for tests. Also provides `DocumentStoreMemory` so tests can inspect and steer it. */
  static readonly layerMemory = (options: {
    readonly documents?: ReadonlyArray<{ readonly filename: string; readonly pages: ReadonlyArray<string> }>
    readonly uploads?: ReadonlyArray<readonly [StorageId, Uint8Array]>
  }): Layer.Layer<DocumentStore | DocumentStoreMemory> =>
    Layer.effect(
      DocumentStore,
      Effect.gen(function* () {
        const memory = yield* DocumentStoreMemory
        return DocumentStore.of({
          list: Effect.sync(() => memory.summaries()),
          readPages: ({ documentId, first, last }) =>
            Effect.fromNullishOr(memory.documents.find((doc) => doc.id === documentId)).pipe(
              Effect.map((doc) => ({
                filename: doc.ref.filename,
                pageCount: doc.pages.length,
                pages: doc.pages.filter((p) => p.page >= first && p.page <= last),
              })),
              Effect.mapError(() => new DocumentNotFound({ documentId })),
            ),
          readUpload: (storageId) =>
            Effect.fromNullishOr(memory.uploads.get(storageId)).pipe(
              Effect.mapError(() => new UploadNotFound({ storageId })),
            ),
          deleteUpload: (storageId) => Effect.sync(() => void memory.uploads.delete(storageId)),
          save: (document) =>
            Effect.sync(() =>
              document.jobId === memory.currentJob ? Option.some(memory.add(document)) : Option.none(),
            ),
        })
      }),
    ).pipe(Layer.provideMerge(Layer.sync(DocumentStoreMemory, () => new MemoryState(options))))
}

interface StoredDocument extends Omit<NewDocument, 'jobId'> {
  readonly id: Id<'documents'>
}

class MemoryState {
  /** Documents saved for any other job are dropped, as for a replaced job. */
  currentJob = 'job-1' as JobId
  readonly documents: Array<StoredDocument> = []
  readonly uploads: Map<StorageId, Uint8Array>

  constructor(options: {
    readonly documents?: ReadonlyArray<{ readonly filename: string; readonly pages: ReadonlyArray<string> }>
    readonly uploads?: ReadonlyArray<readonly [StorageId, Uint8Array]>
  }) {
    this.uploads = new Map(options.uploads)
    for (const { filename, pages } of options.documents ?? []) {
      this.add({
        jobId: this.currentJob,
        file: `file-${filename}` as StorageId,
        ref: parseFilename(filename),
        pages: pages.map((text, i) => ({ page: i + 1, text })),
        chunks: [],
      })
    }
  }

  add(document: NewDocument): Id<'documents'> {
    const id = `doc-${this.documents.length + 1}` as Id<'documents'>
    this.documents.push({ id, file: document.file, ref: document.ref, pages: document.pages, chunks: document.chunks })
    return id
  }

  summaries(): Array<DocumentSummary> {
    const latest = new Set(latestRevisions(this.documents.map((doc) => doc.ref)).map((ref) => ref.filename))
    return this.documents.map((doc) => ({
      id: doc.id,
      pageCount: doc.pages.length,
      isLatest: latest.has(doc.ref.filename),
      ...doc.ref,
    }))
  }
}

/** The state behind `DocumentStore.layerMemory`. */
export class DocumentStoreMemory extends Context.Service<DocumentStoreMemory, MemoryState>()(
  'ffu-analyzer-ts/server/documents/DocumentStore/DocumentStoreMemory',
) {}
