import { access, readFile } from 'node:fs/promises'
import { posix } from 'node:path'
import { Console, Effect } from 'effect'
import { fileSections, lineCitations, missingAdrs, occursIn, pathReferences } from './docRefs.ts'
import { isIgnored, repoFiles } from './git.ts'

const ROOT_DOCS = new Set(['README.md', 'AGENTS.md', 'CLAUDE.md'])
const ADR_DIR = 'docs/adr'
const ADR_INDEX = `${ADR_DIR}/README.md`
const ADR_FILE = /^\d{4}-[\w-]+\.md$/

const read = (path: string) => Effect.promise(() => readFile(path, 'utf8'))

const exists = (path: string) =>
  Effect.promise(() =>
    access(path).then(
      () => true,
      () => false,
    ),
  )

const brokenPaths = (doc: string, markdown: string) =>
  Effect.forEach(pathReferences(markdown, doc), ({ line, text }) =>
    Effect.gen(function* () {
      if ((yield* exists(text)) || (yield* isIgnored(text))) return []
      return [`${doc}:${line}  names ${text}, which does not exist`]
    }),
  ).pipe(Effect.map((found) => found.flat()))

const unknownSymbols = (doc: string, markdown: string) =>
  Effect.forEach(fileSections(markdown), (section) =>
    Effect.gen(function* () {
      if (!(yield* exists(section.file))) return []
      const source = yield* read(section.file)
      return section.identifiers
        .filter(({ text }) => !occursIn(source, text))
        .map(({ line, text }) => `${doc}:${line}  names \`${text}\` under ${section.file}, which does not contain it`)
    }),
  ).pipe(Effect.map((found) => found.flat()))

const citedLines = (doc: string, markdown: string) =>
  lineCitations(markdown).map(
    ({ line, text }) => `${doc}:${line}  cites a line number (${text}); name the file and symbol instead`,
  )

const problemsIn = (doc: string) =>
  Effect.gen(function* () {
    const markdown = yield* read(doc)
    return [
      ...(yield* brokenPaths(doc, markdown)),
      ...(yield* unknownSymbols(doc, markdown)),
      ...citedLines(doc, markdown),
    ]
  })

const unindexedAdrs = (files: ReadonlyArray<string>) =>
  Effect.gen(function* () {
    const adrs = files
      .filter((path) => posix.dirname(path) === ADR_DIR)
      .map((path) => posix.basename(path))
      .filter((name) => ADR_FILE.test(name))
    const index = yield* read(ADR_INDEX)
    return missingAdrs(index, adrs).map((name) => `${ADR_INDEX}  does not list ${name}`)
  })

const check = Effect.gen(function* () {
  const files = yield* repoFiles
  const docs = files.filter((path) => ROOT_DOCS.has(path) || (path.startsWith('docs/') && path.endsWith('.md')))
  const problems = [
    ...(yield* Effect.forEach(docs, problemsIn, { concurrency: 8 })).flat(),
    ...(yield* unindexedAdrs(files)),
  ]
  if (problems.length === 0) return
  yield* Console.error([`Documentation is out of step with the code (${problems.length}):`, ...problems].join('\n'))
  process.exitCode = 1
})

check.pipe(Effect.runPromise)
