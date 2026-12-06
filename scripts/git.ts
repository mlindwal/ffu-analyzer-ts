import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { Effect, Schema } from 'effect'

export class GitFailed extends Schema.TaggedError<GitFailed>()('GitFailed', { message: Schema.String }) {}

const run = promisify(execFile)

export const repoFiles: Effect.Effect<ReadonlyArray<string>, GitFailed> = Effect.tryPromise({
  try: () => run('git', ['ls-files', '--cached', '--others', '--exclude-standard'], { maxBuffer: 16 * 1024 * 1024 }),
  catch: (cause) => new GitFailed({ message: String(cause) }),
}).pipe(Effect.map(({ stdout }) => stdout.split('\n').filter((path) => path !== '')))

export const isIgnored = (path: string): Effect.Effect<boolean> =>
  Effect.tryPromise({
    try: () => run('git', ['check-ignore', '--quiet', '--no-index', path]),
    catch: (cause) => new GitFailed({ message: String(cause) }),
  }).pipe(
    Effect.as(true),
    Effect.catch(() => Effect.succeed(false)),
  )
