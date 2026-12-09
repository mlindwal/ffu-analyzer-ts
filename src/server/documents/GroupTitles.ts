import { Effect } from 'effect'
import { type GroupTitle, parseGroupTitles } from '#domain/DocumentListing'
import { documentRole } from '#domain/DocumentRoles'
import { QueryCtx } from '../convex/ConvexCtx.ts'
import { currentDocuments } from './DocumentQueries.ts'

export const listGroupTitles: Effect.Effect<ReadonlyArray<GroupTitle>, never, QueryCtx> = Effect.gen(function* () {
  const ctx = yield* QueryCtx
  const { documents } = yield* currentDocuments(ctx)
  const af = documents.find((doc) => doc.isLatest && documentRole(doc) === 'administrative')
  if (af === undefined) return []
  const id = ctx.db.normalizeId('documents', af.id)
  if (id === null) return []
  const pages = yield* Effect.promise(() =>
    ctx.db
      .query('pages')
      .withIndex('by_document_page', (q) => q.eq('documentId', id))
      .collect(),
  )
  return parseGroupTitles(pages)
})
