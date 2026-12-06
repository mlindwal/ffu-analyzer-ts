import { ConvexError, type Value } from 'convex/values'
import { Cause, Console, Effect, Exit, Layer, Option, Schema } from 'effect'
import type { AppError } from '#domain/Errors'
import { AppError as AppErrorSchema, InternalError } from '#domain/Errors'
import type {
  ActionCtx as ConvexActionCtx,
  MutationCtx as ConvexMutationCtx,
  QueryCtx as ConvexQueryCtx,
} from '../../../convex/_generated/server.js'
import { ActionCtx, MutationCtx, QueryCtx } from './ConvexCtx.ts'

const encodeAppError = Schema.encodeSync(AppErrorSchema)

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

const withInvocationConsole = <A, E, R>(program: Effect.Effect<A, E, R>) =>
  Effect.provideService(program, Console.Console, globalThis.console)

const run = <A, E extends AppError>(program: Effect.Effect<A, E>): Promise<A> =>
  Effect.runPromiseExit(withInvocationConsole(logDefects(program))).then(exitToConvex)

export const runQuery = <A, E extends AppError>(
  ctx: ConvexQueryCtx,
  program: Effect.Effect<A, E, QueryCtx>,
): Promise<A> => run(Effect.provideService(program, QueryCtx, ctx))

export const runMutation = <A, E extends AppError>(
  ctx: ConvexMutationCtx,
  program: Effect.Effect<A, E, MutationCtx>,
): Promise<A> => run(Effect.provideService(program, MutationCtx, ctx))

export const runAction = <A, E extends AppError, R, LE>(
  ctx: ConvexActionCtx,
  program: Effect.Effect<A, E, R>,
  layer: Layer.Layer<R, LE, ActionCtx>,
): Promise<A> => run(Effect.provide(program, layer.pipe(Layer.orDie, Layer.provide(Layer.succeed(ActionCtx, ctx)))))
