/**
 * The one place where Effect programs meet Convex handlers.
 *
 * Every Convex handler is `(ctx, args) => runX(ctx, program)`. The runner
 * provides the invocation's ctx, runs the program and turns its Exit into
 * what Convex expects:
 *
 * - success → the value
 * - typed failure (an `AppError`) → `ConvexError` with the Schema-encoded error,
 *   which the browser decodes back with `AppError`
 * - defect or interruption → logged in full, then `InternalError` (no internals leak)
 */

import { ConvexError, type Value } from 'convex/values'
import { Cause, Effect, Exit, Layer, Option, Schema } from 'effect'
import type { AppError } from '#domain/Errors'
import { AppError as AppErrorSchema, InternalError } from '#domain/Errors'
import type {
  ActionCtx as ConvexActionCtx,
  MutationCtx as ConvexMutationCtx,
  QueryCtx as ConvexQueryCtx,
} from '../../../convex/_generated/server.js'
import { ActionCtx, MutationCtx, QueryCtx } from './ConvexCtx.ts'

const encodeAppError = Schema.encodeSync(AppErrorSchema)

/** Exported for tests. Throwing is how a Convex handler reports failure. */
export const exitToConvex = <A>(exit: Exit.Exit<A, AppError>): A => {
  if (Exit.isSuccess(exit)) return exit.value
  const error = Option.getOrElse(
    Cause.findErrorOption(exit.cause),
    () => new InternalError({ message: 'Unexpected server error' }),
  )
  throw new ConvexError(encodeAppError(error) as Value)
}

const logDefects = <A, E, R>(program: Effect.Effect<A, E, R>) =>
  program.pipe(Effect.tapCause((cause) => (Cause.hasFails(cause) ? Effect.void : Effect.logError(cause))))

const run = <A, E extends AppError>(program: Effect.Effect<A, E>): Promise<A> =>
  Effect.runPromiseExit(logDefects(program)).then(exitToConvex)

export const runQuery = <A, E extends AppError>(
  ctx: ConvexQueryCtx,
  program: Effect.Effect<A, E, QueryCtx>,
): Promise<A> => run(Effect.provideService(program, QueryCtx, ctx))

export const runMutation = <A, E extends AppError>(
  ctx: ConvexMutationCtx,
  program: Effect.Effect<A, E, MutationCtx>,
): Promise<A> => run(Effect.provideService(program, MutationCtx, ctx))

/**
 * Actions get their services from `layer`, built per invocation on top of the
 * ActionCtx. Layer construction failures (e.g. a missing OPENAI_API_KEY) are
 * deployment errors, so they become defects.
 */
export const runAction = <A, E extends AppError, R, LE>(
  ctx: ConvexActionCtx,
  program: Effect.Effect<A, E, R>,
  layer: Layer.Layer<R, LE, ActionCtx>,
): Promise<A> => run(Effect.provide(program, layer.pipe(Layer.orDie, Layer.provide(Layer.succeed(ActionCtx, ctx)))))
