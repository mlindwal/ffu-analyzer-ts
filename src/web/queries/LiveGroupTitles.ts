import { Effect, Schema } from 'effect'
import { Query } from 'effect/ui'
import { GroupTitle } from '#domain/DocumentListing'
import { AppError } from '#domain/Errors'
import { api } from '../../../convex/_generated/api.js'
import { Convex } from '../backend/Convex.ts'

export class LiveGroupTitles extends Query.StreamService<LiveGroupTitles>()(
  'ffu-analyzer-ts/web/queries/LiveGroupTitles',
  {
    args: {},
    success: Schema.Array(GroupTitle),
    error: AppError,
  },
) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const convex = yield* Convex
      return () => convex.watch(api.documents.groupTitles, {})
    }),
  )
}
