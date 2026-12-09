export interface Placed<A> {
  readonly value: A
  readonly index: number
}

const total = <A>(column: ReadonlyArray<Placed<A>>, weight: (value: A) => number) =>
  column.reduce((sum, placed) => sum + weight(placed.value), 0)

export const balanceColumns = <A>(
  values: ReadonlyArray<A>,
  weight: (value: A) => number,
): readonly [Array<Placed<A>>, Array<Placed<A>>] => {
  const left: Array<Placed<A>> = []
  const right: Array<Placed<A>> = []
  values.forEach((value, index) => {
    const shorter = total(right, weight) < total(left, weight) ? right : left
    shorter.push({ value, index })
  })
  return total(right, weight) > total(left, weight) ? [right, left] : [left, right]
}
