import { Option } from 'effect'

export type Syntax = 'script' | 'css' | 'html'

export interface Comment {
  readonly start: number
  readonly end: number
  readonly line: number
  readonly text: string
}

const SYNTAX_BY_EXTENSION: ReadonlyMap<string, Syntax> = new Map([
  ['.ts', 'script'],
  ['.mts', 'script'],
  ['.js', 'script'],
  ['.mjs', 'script'],
  ['.json', 'script'],
  ['.jsonc', 'script'],
  ['.css', 'css'],
  ['.html', 'html'],
])

export const syntaxOf = (path: string): Option.Option<Syntax> =>
  Option.fromNullishOr(SYNTAX_BY_EXTENSION.get(path.slice(path.lastIndexOf('.')).toLowerCase()))

const KEYWORDS_BEFORE_EXPRESSION = new Set([
  'return',
  'typeof',
  'case',
  'do',
  'else',
  'in',
  'instanceof',
  'new',
  'void',
  'delete',
  'throw',
  'yield',
  'await',
  'of',
])

const VALUE_END = 'value'
const WORD_CHAR = /[\w$]/
const SPACE = /\s/

const lineAt = (source: string, offset: number) => source.slice(0, offset).split('\n').length

const comment = (source: string, start: number, end: number): Comment => ({
  start,
  end,
  line: lineAt(source, start),
  text: source.slice(start, end),
})

const endOfBlockComment = (source: string, start: number) => {
  const close = source.indexOf('*/', start + 2)
  return close === -1 ? source.length : close + 2
}

const endOfLineComment = (source: string, start: number) => {
  const newline = source.indexOf('\n', start)
  return newline === -1 ? source.length : newline
}

const endOfQuoted = (source: string, start: number) => {
  const quote = source[start]
  let index = start + 1
  while (index < source.length) {
    const char = source[index]
    if (char === '\\') index += 2
    else if (char === quote || char === '\n') return index + 1
    else index += 1
  }
  return index
}

const endOfRegex = (source: string, start: number) => {
  let index = start + 1
  let inClass = false
  while (index < source.length) {
    const char = source[index]
    if (char === '\\') index += 2
    else if (char === '\n') return index
    else if (char === '/' && !inClass) return endOfWord(source, index + 1)
    else {
      if (char === '[') inClass = true
      if (char === ']') inClass = false
      index += 1
    }
  }
  return index
}

const endOfWord = (source: string, start: number) => {
  let index = start
  while (index < source.length && WORD_CHAR.test(source[index] ?? '')) index += 1
  return index
}

class ScriptScanner {
  readonly comments: Array<Comment> = []
  private readonly source: string
  private readonly braces: Array<'code' | 'template'> = []
  private index = 0
  private previous = ''

  constructor(source: string) {
    this.source = source
  }

  scan(): ReadonlyArray<Comment> {
    while (this.index < this.source.length) this.step()
    return this.comments
  }

  private step() {
    const char = this.source[this.index] ?? ''
    const next = this.source[this.index + 1] ?? ''
    if (char === '/') this.slash(next)
    else if (char === "'" || char === '"') this.skipTo(endOfQuoted(this.source, this.index), VALUE_END)
    else if (char === '`') this.template(this.index + 1)
    else if (char === '{') this.openBrace()
    else if (char === '}') this.closeBrace()
    else if (WORD_CHAR.test(char)) this.word()
    else if (SPACE.test(char)) this.index += 1
    else this.skipTo(this.index + 1, char)
  }

  private slash(next: string) {
    if (next === '/' || next === '*') {
      const end = next === '/' ? endOfLineComment(this.source, this.index) : endOfBlockComment(this.source, this.index)
      this.comments.push(comment(this.source, this.index, end))
      this.index = end
    } else if (this.regexAllowed()) {
      this.skipTo(endOfRegex(this.source, this.index), VALUE_END)
    } else {
      this.skipTo(this.index + 1, '/')
    }
  }

  private regexAllowed() {
    if (this.previous === '' || KEYWORDS_BEFORE_EXPRESSION.has(this.previous)) return true
    return !(this.previous === VALUE_END || WORD_CHAR.test(this.previous) || [')', ']', '}'].includes(this.previous))
  }

  private word() {
    const end = endOfWord(this.source, this.index)
    this.skipTo(end, this.source.slice(this.index, end))
  }

  private openBrace() {
    this.braces.push('code')
    this.skipTo(this.index + 1, '{')
  }

  private closeBrace() {
    if (this.braces.pop() === 'template') this.template(this.index + 1)
    else this.skipTo(this.index + 1, '}')
  }

  private template(from: number) {
    let index = from
    while (index < this.source.length) {
      const char = this.source[index]
      if (char === '\\') index += 2
      else if (char === '`') return this.skipTo(index + 1, VALUE_END)
      else if (char === '$' && this.source[index + 1] === '{') {
        this.braces.push('template')
        return this.skipTo(index + 2, '{')
      } else index += 1
    }
    this.index = index
  }

  private skipTo(index: number, previous: string) {
    this.index = index
    this.previous = previous
  }
}

const cssComments = (source: string): Array<Comment> => {
  const found: Array<Comment> = []
  let index = 0
  while (index < source.length) {
    const char = source[index]
    if (char === '"' || char === "'") index = endOfQuoted(source, index)
    else if (char === '/' && source[index + 1] === '*') {
      const end = endOfBlockComment(source, index)
      found.push(comment(source, index, end))
      index = end
    } else index += 1
  }
  return found
}

const htmlComments = (source: string): Array<Comment> => {
  const found: Array<Comment> = []
  let open = source.indexOf('<!--')
  while (open !== -1) {
    const close = source.indexOf('-->', open + 4)
    const end = close === -1 ? source.length : close + 3
    found.push(comment(source, open, end))
    open = source.indexOf('<!--', end)
  }
  return found
}

export const findComments = (source: string, syntax: Syntax): ReadonlyArray<Comment> => {
  switch (syntax) {
    case 'script':
      return new ScriptScanner(source).scan()
    case 'css':
      return cssComments(source)
    case 'html':
      return htmlComments(source)
  }
}
