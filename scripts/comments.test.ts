import { assert, describe, it } from '@effect/vitest'
import { Option } from 'effect'
import { findComments, type Syntax, syntaxOf } from './comments.ts'

const texts = (source: string, syntax: Syntax = 'script') => findComments(source, syntax).map((c) => c.text)

describe('findComments in scripts', () => {
  it('finds line and block comments with their line numbers', () => {
    const found = findComments('const a = 1 // one\n/** two\n */\nconst b = 2\n', 'script')
    assert.deepStrictEqual(
      found.map(({ line, text }) => ({ line, text })),
      [
        { line: 1, text: '// one' },
        { line: 2, text: '/** two\n */' },
      ],
    )
  })

  it('ignores comment markers inside strings', () => {
    assert.deepStrictEqual(texts(`const url = 'https://convex.dev' + "/* not */" + 'it\\'s // fine'`), [])
  })

  it('ignores comment markers inside template literals but scans their expressions', () => {
    const open = ['$', '{'].join('')
    const source = `const a = \`http://x ${open}b /* inside */} /* text */ ${open}\`nested ${open}c}\`}\` // after`
    assert.deepStrictEqual(texts(source), ['/* inside */', '// after'])
  })

  it('ignores comment markers inside regex literals, including character classes', () => {
    assert.deepStrictEqual(
      texts(String.raw`const marker = /\[\[([^\]\s:]+):(\d+)\]\]/g
const urls = text.match(/https?:\/\/[^/]+/)
const parts = path.split(/[/\\]/) // split`),
      ['// split'],
    )
  })

  it('tells division from a regex by the token before the slash', () => {
    assert.deepStrictEqual(texts('const half = total / 2 / count // ratio'), ['// ratio'])
    assert.deepStrictEqual(texts('const ok = (a) / b; return /x\\/\\/y/.test(s)'), [])
  })

  it('treats JSON with comments like a script', () => {
    assert.deepStrictEqual(texts('{\n  // why\n  "url": "https://example.com/*"\n}'), ['// why'])
  })
})

describe('findComments in CSS and HTML', () => {
  it('finds CSS block comments outside strings', () => {
    assert.deepStrictEqual(texts('a { content: "/* no */"; } /* yes */ b { background: url(//cdn/x.png) }', 'css'), [
      '/* yes */',
    ])
  })

  it('finds HTML comments', () => {
    assert.deepStrictEqual(texts('<div><!-- a --></div><!--b-->', 'html'), ['<!-- a -->', '<!--b-->'])
  })
})

describe('syntaxOf', () => {
  it('maps code files to a syntax and skips everything else', () => {
    assert.deepStrictEqual(syntaxOf('src/domain/Chunking.ts'), Option.some('script'))
    assert.deepStrictEqual(syntaxOf('biome.jsonc'), Option.some('script'))
    assert.deepStrictEqual(syntaxOf('src/web/styles.css'), Option.some('css'))
    assert.deepStrictEqual(syntaxOf('index.html'), Option.some('html'))
    assert.deepStrictEqual(syntaxOf('docs/PLAN.md'), Option.none())
  })
})
