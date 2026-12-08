import { EventDef } from '../events/event-def'
import { DateSpan } from '../events/date-span'
import { hasBgRendering } from '../event-segs/event-ranges'

/*
What a day table's lane holds: DayGrid's table holds everything; TimeGrid's all-day and timed lanes
divide the events and spans between them
*/
export interface DayTableLane {
  // 'dayGrid': all-day coordinates (DayGridRange, column-in-row), list-item events are one day
  // 'timeGrid': timed coordinates (TimeGridRange, col = dateI)
  kind: 'dayGrid' | 'timeGrid'
  // TimeGrid only, which of its two lanes. undefined: everything (DayGrid)
  allDayFilter?: 'allDay' | 'timed'
}

export const DAY_GRID_LANE: DayTableLane = { kind: 'dayGrid' }
export const TIME_GRID_ALL_DAY_LANE: DayTableLane = { kind: 'dayGrid', allDayFilter: 'allDay' }
export const TIME_GRID_TIMED_LANE: DayTableLane = { kind: 'timeGrid', allDayFilter: 'timed' }

/*
Timed defs go to the timed lane. All-day defs go to the all-day lane, and to the timed lane too
when the def itself (not its source or the calendar) renders as a background
*/
export function isDefInLane(def: EventDef, lane: DayTableLane): boolean {
  switch (lane.allDayFilter) {
    case 'allDay':
      return def.allDay
    case 'timed':
      return !def.allDay || hasBgRendering(def)
    default:
      return true
  }
}

export function isSpanInLane(span: DateSpan, lane: DayTableLane): boolean {
  switch (lane.allDayFilter) {
    case 'allDay':
      return span.allDay
    case 'timed':
      return !span.allDay
    default:
      return true
  }
}
