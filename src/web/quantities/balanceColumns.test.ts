import { assert, describe, it } from '@effect/vitest'
import { Effect, Schema } from 'effect'
import { balanceColumns } from './balanceColumns.ts'

const heights = (column: ReadonlyArray<{ value: number }>) => column.map((placed) => placed.value)
const sum = (column: ReadonlyArray<{ value: number }>) => heights(column).reduce((a, b) => a + b, 0)

describe('balanceColumns', () => {
  it('balances the Mark och VA disciplines that CSS columns left 2335 against 3440, the left column longer', () => {
    const [left, right] = balanceColumns([1220, 1099, 1497, 240, 1557, 98], (height) => height)
    assert.deepStrictEqual(
      [heights(left), heights(right)],
      [
        [1220, 240, 1557],
        [1099, 1497, 98],
      ],
    )
    assert.deepStrictEqual([sum(left), sum(right)], [3017, 2694])
  })

  it('keeps a lone card on the left', () => {
    const [left, right] = balanceColumns([160], (height) => height)
    assert.deepStrictEqual([heights(left), right], [[160], []])
  })

  it.effect.prop(
    'places every card once, each column in reading order, the left never shorter',
    [Schema.Array(Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 2000 })))],
    ([values]) =>
      Effect.sync(() => {
        const [left, right] = balanceColumns(values, (height) => height)
        const indices = (column: ReadonlyArray<{ index: number }>) => column.map((placed) => placed.index)
        assert.deepStrictEqual(
          [...indices(left), ...indices(right)].sort((a, b) => a - b),
          values.map((_, index) => index),
        )
        for (const column of [left, right])
          assert.deepStrictEqual(
            indices(column),
            [...indices(column)].sort((a, b) => a - b),
          )
        assert.isAtLeast(sum(left), sum(right))
      }),
  )
})
