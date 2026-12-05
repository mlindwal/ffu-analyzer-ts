import { Effect, Schema } from 'effect'
import { Query } from 'effect/ui'
import { DocumentSummary } from '#domain/Document'
import { AppError } from '#domain/Errors'
import { api } from '../../../convex/_generated/api.js'
import { Convex } from '../backend/Convex.ts'

/** The current documents with revision metadata, pushed by Convex whenever they change. */
export class LiveDocuments extends Query.StreamService<LiveDocuments>()('ffu-analyzer-ts/web/queries/LiveDocuments', {
  args: {},
  success: Schema.Array(DocumentSummary),
  error: AppError,
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const convex = yield* Convex
      return () => convex.watch(api.documents.list, {})
    }),
  )
}
