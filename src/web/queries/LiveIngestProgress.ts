import { Effect, Schema } from 'effect'
import { Query } from 'effect/ui'
import { IngestProgress } from '#domain/Document'
import { AppError } from '#domain/Errors'
import { api } from '../../../convex/_generated/api.js'
import { Convex } from '../backend/Convex.ts'

/** Server-side progress of the current ingest job (null before the first one), pushed by Convex. */
export class LiveIngestProgress extends Query.StreamService<LiveIngestProgress>()(
  'ffu-analyzer-ts/web/queries/LiveIngestProgress',
  {
    args: {},
    success: Schema.NullOr(IngestProgress),
    error: AppError,
  },
) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const convex = yield* Convex
      return () => convex.watch(api.ingestJobs.progress, {})
    }),
  )
}
