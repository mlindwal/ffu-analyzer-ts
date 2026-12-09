import { Effect, Schema } from 'effect'
import { Query } from 'effect/ui'
import { AppError } from '#domain/Errors'
import { OverviewView } from '#domain/Overview'
import { api } from '../../../convex/_generated/api.js'
import { Convex } from '../backend/Convex.ts'

export class LiveOverview extends Query.StreamService<LiveOverview>()('ffu-analyzer-ts/web/queries/LiveOverview', {
  args: {},
  success: Schema.NullOr(OverviewView),
  error: AppError,
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const convex = yield* Convex
      return () => convex.watch(api.overview.get, {})
    }),
  )
}
