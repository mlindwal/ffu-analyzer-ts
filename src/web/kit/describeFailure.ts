import { Cause, Option } from 'effect'
import { type AppError, describeAppError } from '#domain/Errors'

/** User-facing text for a failed query (`AsyncResult.Failure` carries a Cause, not an error). */
export const describeFailure = (cause: Cause.Cause<AppError>): string =>
  Option.match(Cause.findErrorOption(cause), {
    onNone: () => 'Lost the connection to the server.',
    onSome: describeAppError,
  })
