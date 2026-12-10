/*
The ResourceTimeline screen layout's fill and filler sizes, from its measurements. Pure, so it's
unit-tested in Node
*/

export type PaneFill = [
  // where the slats and the non-resource background events paint, vertically. only the rows in view
  yFillTop: number,
  yFillBottom: number, // the rendered rows' bottom, where the time pane's bottom filler starts
  yFillHeight: number | undefined, // undefined: to the bottom of the canvas
  maxVScroll: number, // 0 when it can't scroll vertically
  // under each pane, the other pane's bottom scrollbar's extra height, so their bodies end level
  spreadsheetBottomFiller: number,
  timelineBottomFiller: number,
  spreadsheetNeedsBottomFiller: boolean,
  timelineNeedsBottomFiller: boolean,
]

export function computePaneFill(
  allowVerticalScrolling: boolean,
  expandRows: boolean,
  rowShift: [start: number, end: number, firstIndex: number] | undefined, // the rendered rows', see computeShift
  totalBodyHeight: number,
  timeClientHeight: number | undefined,
  spreadsheetBottomScrollbarWidth: number | undefined,
  timeBottomScrollbarWidth: number | undefined,
): PaneFill {
  const yFillTop = rowShift?.[0] ?? 0
  const yFillBottom = rowShift?.[1] ?? 0
  let yFillHeight: number | undefined

  if (allowVerticalScrolling) {
    yFillHeight = timeClientHeight != null
      ? Math.max(yFillBottom, timeClientHeight) - yFillTop
      : undefined
  } else {
    yFillHeight = yFillBottom - yFillTop
  }

  const spreadsheetBottomFiller = Math.max(0, (timeBottomScrollbarWidth || 0) - (spreadsheetBottomScrollbarWidth || 0))
  const timelineBottomFiller = Math.max(0, (spreadsheetBottomScrollbarWidth || 0) - (timeBottomScrollbarWidth || 0))

  const maxVScroll = (allowVerticalScrolling && timeClientHeight != null)
    ? Math.max(0, totalBodyHeight - timeClientHeight)
    : 0

  // if rows expand, there's never filler. nor when it can scroll
  const allowBottomFiller = !expandRows && !maxVScroll

  return [
    yFillTop,
    yFillBottom,
    yFillHeight,
    maxVScroll,
    spreadsheetBottomFiller,
    timelineBottomFiller,
    allowBottomFiller || Boolean(spreadsheetBottomFiller),
    allowBottomFiller || Boolean(timelineBottomFiller),
  ]
}
