/**
 * Finds the pages relevant to a question: vector search (meaning) fused with
 * full-text search (exact terms such as AMA codes or "sysselsättningskrav")
 * over the current ingest job's chunks. See `DocumentQueries.searchChunks`.
 */
import { Context, Effect, Layer } from 'effect'
import type { EmbeddingError } from '#domain/Errors'
import type { SearchHit } from '#domain/Retrieval'
import { internal } from '../../../convex/_generated/api.js'
import type { Id } from '../../../convex/_generated/dataModel.js'
import { Embeddings } from '../ai/Embeddings.ts'
import { ActionCtx } from '../convex/ConvexCtx.ts'
import { DocumentStoreMemory } from '../documents/DocumentStore.ts'

/** Results returned to the model per search. */
export const SEARCH_LIMIT = 8
/** Vector candidates fetched before fusion (Convex allows up to 256). */
const VECTOR_CANDIDATES = 24

export class Retriever extends Context.Service<
  Retriever,
  {
    search(query: string): Effect.Effect<ReadonlyArray<SearchHit>, EmbeddingError>
  }
>()('ffu-analyzer-ts/server/retrieval/Retriever') {
  static readonly layer: Layer.Layer<Retriever, never, ActionCtx | Embeddings> = Layer.effect(
    Retriever,
    Effect.gen(function* () {
      const ctx = yield* ActionCtx
      const embeddings = yield* Embeddings
      return Retriever.of({
        search: Effect.fn('Retriever.search')(function* (query) {
          const jobId = yield* Effect.promise(
            (): Promise<Id<'ingestJobs'> | null> => ctx.runQuery(internal.documents.currentJobId, {}),
          )
          if (jobId === null) return []
          const [vector = []] = yield* embeddings.embedAll([query])
          const vectorHits = yield* Effect.promise(() =>
            ctx.vectorSearch('chunks', 'by_embedding', {
              vector: [...vector],
              limit: VECTOR_CANDIDATES,
              filter: (q) => q.eq('jobId', jobId),
            }),
          )
          const hits = yield* Effect.promise(
            (): Promise<ReadonlyArray<SearchHit>> =>
              ctx.runQuery(internal.documents.search, {
                query,
                vectorHits: vectorHits.map((hit) => hit._id),
                limit: SEARCH_LIMIT,
              }),
          )
          yield* Effect.annotateCurrentSpan({ hits: hits.length })
          return hits
        }),
      })
    }),
  )

  /** Word-overlap search over `DocumentStore.layerMemory`'s pages, one hit per matching page. */
  static readonly layerMemory: Layer.Layer<Retriever, never, DocumentStoreMemory> = Layer.effect(
    Retriever,
    Effect.gen(function* () {
      const memory = yield* DocumentStoreMemory
      const words = (text: string) => new Set(text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [])
      return Retriever.of({
        search: (query) =>
          Effect.sync(() => {
            const wanted = words(query)
            const latest = new Map(memory.summaries().map((doc) => [doc.id, doc.isLatest]))
            return memory.documents
              .flatMap((doc) =>
                doc.pages.map((page) => ({
                  score: [...words(page.text)].filter((word) => wanted.has(word)).length,
                  hit: {
                    documentId: doc.id,
                    filename: doc.ref.filename,
                    page: page.page,
                    isLatest: latest.get(doc.id) ?? true,
                    text: page.text,
                  },
                })),
              )
              .filter(({ score }) => score > 0)
              .sort((a, b) => b.score - a.score)
              .slice(0, SEARCH_LIMIT)
              .map(({ hit }) => hit)
          }),
      })
    }),
  )
}
