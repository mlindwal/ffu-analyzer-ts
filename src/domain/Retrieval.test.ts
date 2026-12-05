import { assert, describe, it } from '@effect/vitest'
import { Effect, Schema } from 'effect'
import { fuseRankings } from './Retrieval.ts'

describe('fuseRankings', () => {
  it('ranks what both searches agree on first', () => {
    // "sysselsättningskrav": keyword search finds the exact term, vector search the paraphrases.
    const vector = ['13.7 p1', '09.1 p14', '13.7 p2']
    const keyword = ['13.7 p2', '13.7 p1', 'KFU 2 p1']
    assert.deepStrictEqual(fuseRankings([vector, keyword]), ['13.7 p1', '13.7 p2', '09.1 p14', 'KFU 2 p1'])
  })

  it('keeps a single list in order and handles empty input', () => {
    assert.deepStrictEqual(fuseRankings([['a', 'b', 'c']]), ['a', 'b', 'c'])
    assert.deepStrictEqual(fuseRankings([]), [])
    assert.deepStrictEqual(fuseRankings([[], ['x']]), ['x'])
  })

  it.effect.prop(
    'returns every id exactly once',
    [Schema.Array(Schema.Array(Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 20 }))))],
    ([rankings]) =>
      Effect.sync(() => {
        const unique = rankings.map((ranking) => [...new Set(ranking)])
        const fused = fuseRankings(unique)
        assert.deepStrictEqual([...fused].sort(), [...new Set(unique.flat())].sort())
      }),
  )
})
