/*
Each row's height and top, and the height of them all, including each pane’s own border.
- A row is as tall as `getHeight` says.
- A group cell taller than its rows grows its eligible rows, equally. Innermost columns first.
- If the total is less than `minTotal` (expandRows), every eligible row grows, equally.
`top` is the first row's (the scroll slack), and isn't in the total
*/
export function computeRowGeometry<Row extends { key: string }>(
  { rows, groupCols }: { rows: Row[], groupCols: { key: string, start: number, end: number }[][] },
  getHeight: (key: string) => number,
  minTotal: number | undefined,
  top: number,
  canGrow: (row: Row) => boolean,
  gap = 0,
): [heights: number[], tops: number[], total: number] {
  const rowCnt = rows.length
  const heights = rows.map((row) => getHeight(row.key) || 0)
  // For adding up. Sharing puts fractions in `heights`, which don't add back up exactly, so where a
  // group cell grew its rows, its own height stands in for theirs: at its first row, with 0 for the rest
  const sizes = heights.slice()
  const tops: number[] = []

  function growRows(start: number, end: number, amount: number): void {
    let growCount = 0

    for (let i = start; i < end; i += 1) {
      if (canGrow(rows[i])) {
        growCount += 1
      }
    }
    for (let i = start; i < end; i += 1) {
      if (canGrow(rows[i])) {
        heights[i] += amount / growCount
      }
    }
  }

  for (let colIndex = groupCols.length - 1; colIndex >= 0; colIndex -= 1) {
    for (const { key, start, end } of groupCols[colIndex]) {
      const cellSize = (getHeight(key) || 0) - gap * (end - start - 1) // without gaps
      let rowsSize = 0

      for (let i = start; i < end; i += 1) {
        rowsSize += sizes[i]
      }
      if (cellSize > rowsSize) {
        growRows(start, end, cellSize - rowsSize)
        sizes.fill(0, start, end)
        sizes[start] = cellSize
      }
    }
  }

  let total = rowCnt ? gap * (rowCnt - 1) : 0

  for (const size of sizes) {
    total += size
  }
  // the floor even when no row can grow, like an empty body's
  if (minTotal != null && minTotal > total) {
    growRows(0, rowCnt, minTotal - total)
    total = minTotal
  }

  for (const height of heights) {
    tops.push(top)
    top += height + gap
  }

  return [heights, tops, total]
}
