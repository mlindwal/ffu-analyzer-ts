/**
 * Convex rejects mutations above a deployment's write rate ("Too many writes per second").
 * Ingest writes many embedding rows from parallel actions, so its mutations retry those
 * rejections with backoff. Any other rejection stays a defect, as with `Effect.promise`.
 */
import { Effect, Schedule, Schema } from 'effect'

export class WriteRateLimited extends Schema.TaggedError<WriteRateLimited>()('WriteRateLimited', {
  message: Schema.String,
}) {}

class ConvexCallFailed extends Schema.TaggedError<ConvexCallFailed>()('ConvexCallFailed', {
  cause: Schema.Defect(),
}) {}

const isRateLimit = (message: string) => /too many (writes|bytes|requests)|rate limit|overloaded/i.test(message)

/** Runs a mutation call from an action, retrying write-rate rejections for up to about a minute. */
export const withWriteRetry = <A>(call: () => Promise<A>): Effect.Effect<A> =>
  Effect.tryPromise({
    try: call,
    catch: (cause) =>
      cause instanceof Error && isRateLimit(cause.message)
        ? new WriteRateLimited({ message: cause.message })
        : new ConvexCallFailed({ cause }),
  }).pipe(
    Effect.catchTag('ConvexCallFailed', ({ cause }) => Effect.die(cause)),
    Effect.retry(
      Schedule.min([Schedule.exponential('250 millis'), Schedule.spaced('8 seconds')]).pipe(
        Schedule.jittered,
        Schedule.upTo({ times: 12 }),
      ),
    ),
    Effect.orDie,
  )
