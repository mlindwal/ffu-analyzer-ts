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
