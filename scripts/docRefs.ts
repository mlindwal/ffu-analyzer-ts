import { posix } from 'node:path'

export interface Located {
  readonly line: number
  readonly text: string
}

export interface FileSection {
  readonly line: number
  readonly file: string
  readonly identifiers: ReadonlyArray<Located>
}

const REPO_ROOTS = ['src', 'convex', 'evals', 'scripts', 'docs', '.github', '.githooks']
const ROOT_FILES = new Set([
  'package.json',
  'biome.jsonc',
  'tsconfig.json',
  'tsconfig.base.json',
  'vite.config.ts',
  'vitest.config.ts',
  'wrangler.jsonc',
  'index.html',
  'README.md',
  'AGENTS.md',
  'CLAUDE.md',
])
const PATH_CHARS = /^[\w.\-/]+$/
const HAS_EXTENSION = /\.[a-z]+$/i
const IDENTIFIER = /^[A-Za-z_$][\w$]*(?:\.[A-Za-z_$][\w$]*)*$/
const CODE_SPAN = /`([^`\n]+)`/g
const LINK_TARGET = /\]\(([^)\s]+)\)/g
const HEADING = /^#{1,6}\s/
const FENCE = /^\s*(```|~~~)/
const EXTERNAL = /^[a-z][a-z+.-]*:/i
const LINE_CITATIONS = [/[\w./-]+\.(?:ts|js|json|jsonc|css|html|md):\d+/g, /\blines? \d+(?:\s*[-–]\s*\d+)?\b/gi]

const isRepoPath = (text: string) =>
  PATH_CHARS.test(text) &&
  !text.includes('..') &&
  (HAS_EXTENSION.test(text) || text.endsWith('/')) &&
  (ROOT_FILES.has(text) || REPO_ROOTS.some((root) => text.startsWith(`${root}/`)))

export const proseLines = (markdown: string): ReadonlyArray<Located> => {
  let fenced = false
  return markdown.split('\n').flatMap((text, index) => {
    if (FENCE.test(text)) {
      fenced = !fenced
      return []
    }
    return fenced ? [] : [{ line: index + 1, text }]
  })
}

const codeSpans = (text: string) => [...text.matchAll(CODE_SPAN)].map((match) => match[1] ?? '')

const linkPaths = (text: string, docPath: string) =>
  [...text.matchAll(LINK_TARGET)]
    .map((match) => (match[1] ?? '').split('#')[0] ?? '')
    .filter((target) => target !== '' && !EXTERNAL.test(target))
    .map((target) => posix.normalize(posix.join(posix.dirname(docPath), decodeURI(target))))

export const pathReferences = (markdown: string, docPath: string): ReadonlyArray<Located> =>
  proseLines(markdown).flatMap(({ line, text }) => [
    ...linkPaths(text, docPath).map((path) => ({ line, text: path })),
    ...codeSpans(text)
      .filter(isRepoPath)
      .map((path) => ({ line, text: path })),
  ])

const headingFile = (text: string) => codeSpans(text).find((span) => isRepoPath(span) && HAS_EXTENSION.test(span))

export const fileSections = (markdown: string): ReadonlyArray<FileSection> => {
  const sections: Array<{ line: number; file: string; identifiers: Array<Located> }> = []
  let current: (typeof sections)[number] | undefined
  for (const { line, text } of proseLines(markdown)) {
    if (HEADING.test(text)) {
      const file = headingFile(text)
      current = file === undefined ? undefined : { line, file, identifiers: [] }
      if (current !== undefined) sections.push(current)
    } else if (current !== undefined) {
      for (const span of codeSpans(text).filter((s) => IDENTIFIER.test(s)))
        current.identifiers.push({ line, text: span })
    }
  }
  return sections
}

export const lineCitations = (markdown: string): ReadonlyArray<Located> =>
  proseLines(markdown).flatMap(({ line, text }) =>
    LINE_CITATIONS.flatMap((pattern) => [...text.matchAll(pattern)].map((match) => ({ line, text: match[0] }))),
  )

export const occursIn = (source: string, identifier: string): boolean =>
  identifier
    .split('.')
    .every((segment) => new RegExp(`(?<![\\w$])${segment.replace(/\$/g, '\\$')}(?![\\w$])`).test(source))

export const missingAdrs = (index: string, adrFiles: ReadonlyArray<string>): ReadonlyArray<string> =>
  adrFiles.filter((file) => !index.includes(`](${file})`))
