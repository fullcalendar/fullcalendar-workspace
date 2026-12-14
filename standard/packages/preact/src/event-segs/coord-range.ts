import { EventRangeProps } from './event-ranges'
import { DateValueRange } from '../datelib/date-value'

/*
TODO: try to move everything to CoordRange
*/
export interface CoordSpan {
  start: number
  size: number
}

export interface CoordRange {
  start: number
  end: number
}

export interface SlicedCoordRange extends CoordRange {
  isStart: boolean
  isEnd: boolean
}

// NOTE: numeric span algebra (intersection, subtraction, unions, sorted
// searches) lives in seg-placement/span-math.ts; CoordRange is structurally
// identical to its LateralSpan.

// { eventRange }
// -------------------------------------------------------------------------------------------------

// from the earliest start to the latest end. the event ranges are all of their axis's kind
export function computeSegsDates(segs: EventRangeProps[]): DateValueRange {
  return {
    kind: segs[0].eventRange.kind,
    range: {
      start: Math.min(...segs.map((seg) => seg.eventRange.range.start)),
      end: Math.max(...segs.map((seg) => seg.eventRange.range.end)),
    },
  } as DateValueRange
}
