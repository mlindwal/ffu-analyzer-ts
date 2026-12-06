import { Cause, Option } from 'effect'
import { type AppError, describeAppError } from '#domain/Errors'

export const describeFailure = (cause: Cause.Cause<AppError>): string =>
  Option.match(Cause.findErrorOption(cause), {
    onNone: () => 'Lost the connection to the server.',
    onSome: describeAppError,
  })
