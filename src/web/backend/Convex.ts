/**
 * The browser's connection to the Convex backend.
 *
 * Every call fails with a decoded `AppError`: the server's typed errors come
 * back as `ConvexError` data (see `src/server/convex/run.ts`), anything else
 * (network, auth, a server bug) becomes `InternalError`.
 *
 * A platform Layer: `main.ts` provides `Convex.layer(url)`, tests provide
 * `Convex.layerTest(...)`.
 */

import { ConvexClient } from 'convex/browser'
import { type FunctionArgs, type FunctionReference, type FunctionReturnType, getFunctionName } from 'convex/server'
import { ConvexError } from 'convex/values'
import { Cause, Context, Effect, Layer, Option, Queue, Schema, Stream } from 'effect'
import { AppError, InternalError } from '#domain/Errors'

type Ref<Kind extends 'query' | 'mutation' | 'action'> = FunctionReference<Kind>

const decodeAppError = Schema.decodeUnknownOption(AppError)

export const toAppError = (cause: unknown): AppError =>
  cause instanceof ConvexError
    ? Option.getOrElse(decodeAppError(cause.data), () => new InternalError({ message: 'Unrecognised server error' }))
    : new InternalError({ message: cause instanceof Error ? cause.message : String(cause) })

export class Convex extends Context.Service<
  Convex,
  {
    query<Q extends Ref<'query'>>(ref: Q, args: FunctionArgs<Q>): Effect.Effect<FunctionReturnType<Q>, AppError>
    mutation<M extends Ref<'mutation'>>(ref: M, args: FunctionArgs<M>): Effect.Effect<FunctionReturnType<M>, AppError>
    action<A extends Ref<'action'>>(ref: A, args: FunctionArgs<A>): Effect.Effect<FunctionReturnType<A>, AppError>
    /** The query's result now and after every change on the server. */
    watch<Q extends Ref<'query'>>(ref: Q, args: FunctionArgs<Q>): Stream.Stream<FunctionReturnType<Q>, AppError>
  }
>()('ffu-analyzer-ts/web/backend/Convex') {
  static readonly layer = (url: string): Layer.Layer<Convex> =>
    Layer.effect(
      Convex,
      Effect.gen(function* () {
        const client = yield* Effect.acquireRelease(
          Effect.sync(() => new ConvexClient(url)),
          (client) => Effect.promise(() => client.close()),
        )
        return Convex.of({
          query: (ref, args) => Effect.tryPromise({ try: () => client.query(ref, args), catch: toAppError }),
          mutation: (ref, args) => Effect.tryPromise({ try: () => client.mutation(ref, args), catch: toAppError }),
          action: (ref, args) => Effect.tryPromise({ try: () => client.action(ref, args), catch: toAppError }),
          watch: (ref, args) =>
            Stream.callback(
              Effect.fnUntraced(function* (queue) {
                yield* Effect.acquireRelease(
                  Effect.sync(() =>
                    client.onUpdate(
                      ref,
                      args,
                      (value) => Queue.offerUnsafe(queue, value),
                      (error) => Queue.failCauseUnsafe(queue, Cause.fail(toAppError(error))),
                    ),
                  ),
                  (unsubscribe) => Effect.sync(() => unsubscribe()),
                )
              }),
            ),
        })
      }),
    )

  /**
   * A fake backend keyed by Convex function name ("documents:list", "chat:ask").
   * Calling a function without a handler is a defect, so a test notices.
   */
  static readonly layerTest = (handlers: {
    readonly [name: string]: (args: never) => Effect.Effect<unknown, AppError>
  }): Layer.Layer<Convex> => {
    const call = (ref: Ref<'query' | 'mutation' | 'action'>, args: unknown) => {
      const name = getFunctionName(ref)
      const handler = handlers[name]
      return handler === undefined
        ? Effect.die(`Convex.layerTest: no handler for ${name}`)
        : (handler as (args: unknown) => Effect.Effect<never, AppError>)(args)
    }
    return Layer.succeed(
      Convex,
      Convex.of({
        query: call,
        mutation: call,
        action: call,
        watch: (ref, args) => Stream.fromEffect(call(ref, args)),
      }),
    )
  }
}
