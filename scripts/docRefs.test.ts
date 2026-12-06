import { assert, describe, it } from '@effect/vitest'
import { fileSections, lineCitations, missingAdrs, occursIn, pathReferences } from './docRefs.ts'

const texts = (located: ReadonlyArray<{ readonly text: string }>) => located.map((l) => l.text)

describe('pathReferences', () => {
  it('resolves relative links against the document and takes repository paths from code spans', () => {
    const markdown = [
      'See [the runner](../src/server/convex/run.ts) and [ADR 1](adr/0001-no-comments-in-code.md#context).',
      'Config lives in `biome.jsonc` and `src/web/tsconfig.json`; results go to `evals/results/`.',
      'Not paths: `npm run check`, `#domain/FfuDocument`, `convex/server`, `src/web/**`, [site](https://convex.dev), [top](#contents).',
    ].join('\n')
    assert.deepStrictEqual(texts(pathReferences(markdown, 'docs/ONBOARDING.md')), [
      'src/server/convex/run.ts',
      'docs/adr/0001-no-comments-in-code.md',
      'biome.jsonc',
      'src/web/tsconfig.json',
      'evals/results/',
    ])
  })

  it('skips fenced code blocks but keeps line numbers', () => {
    const markdown = ['```ts', "import x from 'src/gone.ts'", '```', 'Read `src/domain/Chunking.ts`.'].join('\n')
    assert.deepStrictEqual(pathReferences(markdown, 'README.md'), [{ line: 4, text: 'src/domain/Chunking.ts' }])
  })
})

describe('fileSections', () => {
  it('pairs each file heading with the identifiers named below it, until the next heading', () => {
    const markdown = [
      '## Domain (`src/domain`)',
      'Uses `Schema`.',
      '### `src/domain/Retrieval.ts`',
      '- `fuseRankings` with `RRF_K`; see `src/domain/Retrieval.test.ts` and `KFU 2`.',
      '### Something else',
      '- `notChecked`',
    ].join('\n')
    assert.deepStrictEqual(fileSections(markdown), [
      {
        line: 3,
        file: 'src/domain/Retrieval.ts',
        identifiers: [
          { line: 4, text: 'fuseRankings' },
          { line: 4, text: 'RRF_K' },
        ],
      },
    ])
  })
})

describe('occursIn', () => {
  it('matches whole identifiers, and every segment of a dotted name', () => {
    const source = 'export const fuseRankings = () => api.ingestJobs.start'
    assert.isTrue(occursIn(source, 'fuseRankings'))
    assert.isTrue(occursIn(source, 'ingestJobs.start'))
    assert.isFalse(occursIn(source, 'fuse'))
    assert.isFalse(occursIn(source, 'ingestJobs.stop'))
  })
})

describe('lineCitations', () => {
  it('finds line numbers cited in prose', () => {
    const markdown = 'See `run.ts:28-35`, then lines 51–78 of the agent. A one-line pitch is fine.'
    assert.deepStrictEqual(texts(lineCitations(markdown)), ['run.ts:28', 'lines 51–78'])
  })
})

describe('missingAdrs', () => {
  it('lists ADR files the index does not link', () => {
    const index = '| [0001](0001-no-comments-in-code.md) | … |'
    assert.deepStrictEqual(missingAdrs(index, ['0001-no-comments-in-code.md', '0002-effect-for-all-logic.md']), [
      '0002-effect-for-all-logic.md',
    ])
  })
})
