/*
The row at a y coordinate: the first whose bottom is below it, so the border under a row is the next
row's. -1 when below every row. A bottom is a sum of fractions when rows share a height, and can come
out a hair over, so a y that close to it counts as at it
*/
export function findRowAt(heights: number[], tops: number[], y: number): number {
  for (let i = 0; i < tops.length; i += 1) {
    if (tops[i] + heights[i] - y > 1e-6) {
      return i
    }
  }

  return -1
}
