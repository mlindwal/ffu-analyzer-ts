/**
 * The Convex function context of the current invocation, as services.
 *
 * Provided per call by the runners in `./run.ts`; never constructed elsewhere.
 * Services that need Convex (database, storage, other functions) read one of
 * these in their Layer, so their interfaces stay free of `ctx`.
 */
import { Context } from 'effect'
import type {
  ActionCtx as ConvexActionCtx,
  MutationCtx as ConvexMutationCtx,
  QueryCtx as ConvexQueryCtx,
} from '../../../convex/_generated/server.js'

export class QueryCtx extends Context.Service<QueryCtx, ConvexQueryCtx>()(
  'ffu-analyzer-ts/server/convex/ConvexCtx/QueryCtx',
) {}

export class MutationCtx extends Context.Service<MutationCtx, ConvexMutationCtx>()(
  'ffu-analyzer-ts/server/convex/ConvexCtx/MutationCtx',
) {}

export class ActionCtx extends Context.Service<ActionCtx, ConvexActionCtx>()(
  'ffu-analyzer-ts/server/convex/ConvexCtx/ActionCtx',
) {}
