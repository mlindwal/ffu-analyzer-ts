import { assert, describe, it } from '@effect/vitest'
import { ConvexError, type Value } from 'convex/values'
import { Cause, Exit, Schema } from 'effect'
import { AppError, InternalError, LanguageModelError } from '#domain/Errors'
import { exitToConvex } from './run.ts'

const thrown = (f: () => unknown): unknown => {
  try {
    f()
  } catch (error) {
    return error
  }
  return assert.fail('expected a throw')
}

const decodeAppError = Schema.decodeUnknownSync(AppError)

describe('exitToConvex', () => {
  it('returns the value of a success', () => {
    assert.strictEqual(exitToConvex(Exit.succeed(42)), 42)
  })

  it('throws a typed failure as ConvexError data the browser can decode', () => {
    const error = new LanguageModelError({ message: 'rate limited' })
    const convexError = thrown(() => exitToConvex(Exit.fail(error)))

    assert.instanceOf(convexError, ConvexError)
    assert.deepStrictEqual(decodeAppError((convexError as ConvexError<Value>).data), error)
  })

  it('hides defects behind InternalError', () => {
    const convexError = thrown(() => exitToConvex(Exit.failCause(Cause.die(new Error('db exploded')))))

    assert.deepStrictEqual(
      decodeAppError((convexError as ConvexError<Value>).data),
      new InternalError({ message: 'Unexpected server error' }),
    )
  })
})
