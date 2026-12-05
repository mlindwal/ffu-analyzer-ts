import { assert, describe, it } from '@effect/vitest'
import { Cause, Effect, Exit, Fiber } from 'effect'
import { TestClock } from 'effect/testing'
import { withWriteRetry } from './writeRetry.ts'

const rateLimited = new Error(
  'Too many writes per second. Your deployment is limited to 4 MiB bytes written per second.',
)

/** A mutation call that rejects with `errors` first, then resolves with 'ok'; counts its calls. */
const flaky = (errors: ReadonlyArray<Error>) => {
  let calls = 0
  const call = () => {
    const error = errors[calls]
    calls += 1
    return error === undefined ? Promise.resolve('ok') : Promise.reject(error)
  }
  return { call, calls: () => calls }
}

describe('withWriteRetry', () => {
  it.effect('retries write-rate rejections until the mutation goes through', () =>
    Effect.gen(function* () {
      const mutation = flaky([rateLimited, rateLimited, rateLimited])
      const fiber = yield* Effect.forkChild(withWriteRetry(mutation.call))
      yield* TestClock.adjust('1 minute')
      assert.strictEqual(yield* Fiber.join(fiber), 'ok')
      assert.strictEqual(mutation.calls(), 4)
    }),
  )

  it.effect('treats any other rejection as a defect without retrying', () =>
    Effect.gen(function* () {
      const mutation = flaky([new Error('Value is too large')])
      const exit = yield* Effect.exit(withWriteRetry(mutation.call))
      assert.isTrue(Exit.isFailure(exit) && Cause.hasDies(exit.cause))
      assert.strictEqual(mutation.calls(), 1)
    }),
  )
})
