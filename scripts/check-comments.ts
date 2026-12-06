import { readFile } from 'node:fs/promises'
import { Console, Effect, Option } from 'effect'
import { findComments, syntaxOf } from './comments.ts'
import { repoFiles } from './git.ts'

const GENERATED = 'convex/_generated/'
const MAX_SHOWN_CHARS = 80

const commentsIn = (path: string) =>
  Option.match(syntaxOf(path), {
    onNone: () => Effect.succeed([]),
    onSome: (syntax) =>
      Effect.promise(() => readFile(path, 'utf8')).pipe(
        Effect.map((source) =>
          findComments(source, syntax).map(
            (c) => `${path}:${c.line}  ${c.text.split('\n')[0]?.slice(0, MAX_SHOWN_CHARS)}`,
          ),
        ),
      ),
  })

const check = Effect.gen(function* () {
  const files = (yield* repoFiles).filter((path) => !path.startsWith(GENERATED))
  const found = (yield* Effect.forEach(files, commentsIn, { concurrency: 16 })).flat()
  if (found.length === 0) return
  yield* Console.error(
    [
      `Comments are not allowed in code (docs/adr/0001-no-comments-in-code.md). Found ${found.length}:`,
      ...found,
      'Name things so the code explains itself; put decisions in docs/adr/ and module contracts in docs/modules.md.',
    ].join('\n'),
  )
  process.exitCode = 1
})

check.pipe(Effect.runPromise)
