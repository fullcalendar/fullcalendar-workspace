/*
Where the ResourceTimeline screen layout paints vertically, from its measurements. Pure, so it's
unit-tested in Node
*/

export type PaneFill = [
  // where the slats and the non-resource background events paint, vertically. only the rows in view
  yFillTop: number,
  yFillHeight: number | undefined, // undefined: to the bottom of the canvas
  maxVScroll: number, // 0 when it can't scroll vertically
]

export function computePaneFill(
  allowVerticalScrolling: boolean,
  rowShift: [start: number, end: number, firstIndex: number] | undefined, // the rendered rows', see computeShift
  totalBodyHeight: number,
  timeClientHeight: number | undefined,
): PaneFill {
  const [yFillTop, yFillBottom] = rowShift || [0, 0]
  let yFillHeight: number | undefined
  let maxVScroll = 0

  if (!allowVerticalScrolling) {
    yFillHeight = yFillBottom - yFillTop
  } else if (timeClientHeight != null) {
    yFillHeight = Math.max(yFillBottom, timeClientHeight) - yFillTop
    maxVScroll = Math.max(0, totalBodyHeight - timeClientHeight)
  }

  return [yFillTop, yFillHeight, maxVScroll]
}
