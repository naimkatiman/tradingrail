// The lowest and highest of a long list. Math.min(...list) passes every value as an argument, and
// a browser or Node runs out of stack at about a hundred thousand of them, which a long backtest
// or a year of one-minute trades reaches. These loop instead and answer as Math.min and Math.max
// do: Infinity or -Infinity for an empty list, NaN when any value is NaN.

export function lowest(values) {
  let low = Infinity
  for (const v of values) {
    if (Number.isNaN(v)) return NaN
    if (v < low) low = v
  }
  return low
}

export function highest(values) {
  let high = -Infinity
  for (const v of values) {
    if (Number.isNaN(v)) return NaN
    if (v > high) high = v
  }
  return high
}
