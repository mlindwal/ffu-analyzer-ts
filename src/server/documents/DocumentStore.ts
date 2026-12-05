/**
 * Documents and uploads as seen from a Convex action.
 *
 * Actions have no database access of their own, so the live Layer goes
 * through internal Convex functions (`convex/documents.ts`) and file storage.
 */

import { Context, Effect, Layer } from 'effect'
import type { DocumentSummary } from '#domain/Document'
import { DocumentNotFound, UploadNotFound } from '#domain/Errors'
import { api, internal } from '../../../convex/_generated/api.js'
import type { Id } from '../../../convex/_generated/dataModel.js'
import { ActionCtx } from '../convex/ConvexCtx.ts'

export type StorageId = Id<'_storage'>

export class DocumentStore extends Context.Service<
  DocumentStore,
  {
    readonly list: Effect.Effect<ReadonlyArray<DocumentSummary>>
    /** Extracted text of a document. `documentId` is untrusted (it may come from the model). */
    readText(documentId: string): Effect.Effect<string, DocumentNotFound>
    readUpload(storageId: StorageId): Effect.Effect<Uint8Array, UploadNotFound>
    deleteUpload(storageId: StorageId): Effect.Effect<void>
    save(doc: { readonly filename: string; readonly text: string }): Effect.Effect<string>
  }
>()('ffu-analyzer-ts/server/documents/DocumentStore') {
  static readonly layer: Layer.Layer<DocumentStore, never, ActionCtx> = Layer.effect(
    DocumentStore,
    Effect.gen(function* () {
      const ctx = yield* ActionCtx

      const readBlob = (storageId: StorageId) => Effect.promise(() => ctx.storage.get(storageId))

      return DocumentStore.of({
        list: Effect.promise(() => ctx.runQuery(api.documents.list, {})),

        readText: Effect.fn('DocumentStore.readText')(function* (documentId) {
          const textFile = yield* Effect.promise(() => ctx.runQuery(internal.documents.findTextFile, { documentId }))
          const blob = textFile === null ? null : yield* readBlob(textFile)
          if (blob === null) return yield* new DocumentNotFound({ documentId })
          return yield* Effect.promise(() => blob.text())
        }),

        readUpload: Effect.fn('DocumentStore.readUpload')(function* (storageId) {
          const blob = yield* readBlob(storageId)
          if (blob === null) return yield* new UploadNotFound({ storageId })
          return new Uint8Array(yield* Effect.promise(() => blob.arrayBuffer()))
        }),

        deleteUpload: (storageId) => Effect.promise(() => ctx.storage.delete(storageId)),

        save: Effect.fn('DocumentStore.save')(function* ({ filename, text }) {
          const textFile = yield* Effect.promise(() => ctx.storage.store(new Blob([text], { type: 'text/plain' })))
          return yield* Effect.promise(() => ctx.runMutation(internal.documents.insert, { filename, text: textFile }))
        }),
      })
    }),
  )

  /** In-memory store for tests. Also provides `DocumentStoreMemory` so tests can inspect what was written. */
  static readonly layerMemory = (options: {
    readonly documents?: ReadonlyArray<{ readonly filename: string; readonly text: string }>
    readonly uploads?: ReadonlyArray<readonly [StorageId, Uint8Array]>
  }): Layer.Layer<DocumentStore | DocumentStoreMemory> =>
    Layer.effect(
      DocumentStore,
      Effect.gen(function* () {
        const memory = yield* DocumentStoreMemory
        return DocumentStore.of({
          list: Effect.sync(() => memory.documents.map(({ id, filename }) => ({ id, filename }))),
          readText: (documentId) =>
            Effect.fromNullishOr(memory.documents.find((doc) => doc.id === documentId)?.text).pipe(
              Effect.mapError(() => new DocumentNotFound({ documentId })),
            ),
          readUpload: (storageId) =>
            Effect.fromNullishOr(memory.uploads.get(storageId)).pipe(
              Effect.mapError(() => new UploadNotFound({ storageId })),
            ),
          deleteUpload: (storageId) => Effect.sync(() => void memory.uploads.delete(storageId)),
          save: (doc) => Effect.sync(() => memory.add(doc)),
        })
      }),
    ).pipe(Layer.provideMerge(Layer.sync(DocumentStoreMemory, () => new MemoryState(options))))
}

class MemoryState {
  readonly documents: Array<{ readonly id: string; readonly filename: string; readonly text: string }> = []
  readonly uploads: Map<StorageId, Uint8Array>

  constructor(options: {
    readonly documents?: ReadonlyArray<{ readonly filename: string; readonly text: string }>
    readonly uploads?: ReadonlyArray<readonly [StorageId, Uint8Array]>
  }) {
    this.uploads = new Map(options.uploads)
    for (const doc of options.documents ?? []) this.add(doc)
  }

  add(doc: { readonly filename: string; readonly text: string }): string {
    const id = `doc-${this.documents.length + 1}`
    this.documents.push({ id, ...doc })
    return id
  }
}

/** The state behind `DocumentStore.layerMemory`. */
export class DocumentStoreMemory extends Context.Service<DocumentStoreMemory, MemoryState>()(
  'ffu-analyzer-ts/server/documents/DocumentStore/DocumentStoreMemory',
) {}
