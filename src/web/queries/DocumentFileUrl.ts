import { Effect, Schema } from 'effect'
import { Query } from 'effect/ui'
import { AppError } from '#domain/Errors'
import { api } from '../../../convex/_generated/api.js'
import { Convex } from '../backend/Convex.ts'

/** Where to load a document's PDF from; null once the document is gone. */
export class DocumentFileUrl extends Query.StreamService<DocumentFileUrl>()(
  'ffu-analyzer-ts/web/queries/DocumentFileUrl',
  {
    args: { documentId: Schema.String },
    success: Schema.NullOr(Schema.String),
    error: AppError,
  },
) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const convex = yield* Convex
      return ({ documentId }) => convex.watch(api.documents.fileUrl, { documentId })
    }),
  )
}
