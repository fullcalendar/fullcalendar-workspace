import { DateMarker, isMarker, markersEqual } from '../datelib/marker'
import { Duration } from '../datelib/duration'
import { useMemo, useState } from 'react'
import { DateProfile } from '../date-profile/DateProfileGenerator'
import { CalendarContext } from '../context/CalendarContext'
import { EventStore } from '../events/event-store'
import { EventUiBases } from '../events/event-ui'
import { EventInteractionState } from '../interactions/event-interaction-state'
import { memoize } from '../util/memoize'
import { isPropsEqualWithFunc } from '../util/object'
import { isArraysEqual } from '../util/array'
import { TimeGridRange, organizeSegsByCol } from './time-grid-range'
import { SliceableProps, SlicedProps } from '../event-segs/slicing'
import { DayTableModel } from './model'
import { DayTableLane, isDefInLane, isSpanInLane } from './lanes'
import {
  DayTableRange,
  DayTableSeg,
  sliceDayTableBusinessHours,
  sliceDayTableDateSelection,
  sliceDayTableEvents,
  sliceDayTableInteraction,
} from './slice-ranges'
import { sliceDayTableNowIndicator } from './now-indicator'
import { createEventRangeReuse } from './range-reuse'

/*
A day table lane's segs (DayGrid's table, or one of TimeGrid's two lanes), in its date coordinates.
Each category reslices when its inputs change. The events keep their eventRange objects through it
(range-reuse.ts), and a reslice that gives the same segs keeps the previous array. The resource views
have their own (premium resource-day-table/slicing.ts)
*/
export function useDayTableSegs<R extends DayTableRange>(
  props: SliceableProps,
  model: DayTableModel,
  lane: DayTableLane,
  dateProfile: DateProfile,
  nextDayThreshold: Duration | null,
  context: CalendarContext,
): SlicedProps<R> {
  const [caches] = useState(createDayTableSegCaches)
  const { daySeries, dayCols } = model
  const { eventUiBases, dateSelection } = props
  const events = caches.events(props.eventStore, eventUiBases, model, lane, dateProfile, nextDayThreshold)

  return {
    fgEventSegs: caches.fg(events.fg) as any,
    bgEventSegs: caches.bg(events.bg) as any,
    businessHourSegs: caches.businessHours(
      props.businessHours, daySeries, dayCols, lane, dateProfile, nextDayThreshold, context,
    ) as any,
    dateSelectionSegs: caches.dateSelection(
      dateSelection && isSpanInLane(dateSelection, lane) ? dateSelection : null,
      eventUiBases, daySeries, dayCols, lane, dateProfile, nextDayThreshold, context,
    ) as any,
    eventDrag: caches.eventDrag(props.eventDrag, eventUiBases, model, lane, dateProfile, nextDayThreshold) as any,
    eventResize: caches.eventResize(props.eventResize, eventUiBases, model, lane, dateProfile, nextDayThreshold) as any,
    eventSelection: props.eventSelection,
  }
}

function createDayTableSegCaches() {
  const reuse = createEventRangeReuse()

  return {
    events: memoize((
      eventStore: EventStore,
      eventUiBases: EventUiBases,
      model: DayTableModel,
      lane: DayTableLane,
      dateProfile: DateProfile,
      nextDayThreshold: Duration | null,
    ) => {
      const segs = sliceDayTableEvents(
        eventStore, eventUiBases, model.daySeries, model.dayCols, lane, dateProfile, nextDayThreshold,
      )

      reuse({ '': segs }, eventUiBases, {})

      return segs
    }),
    fg: memoize(passSegs, isSegsEqual),
    bg: memoize(passSegs, isSegsEqual),
    businessHours: memoize(sliceDayTableBusinessHours),
    dateSelection: memoize(sliceDayTableDateSelection),
    eventDrag: memoize(sliceInteraction),
    eventResize: memoize(sliceInteraction),
  }
}

function passSegs(segs: DayTableSeg[]): DayTableSeg[] {
  return segs
}

/*
Whether a reslice gave the same segs: the same event ranges at the same coordinates. Its segs are new
objects, and TimeGrid's carry new dates (compared by value). An event added to the other TimeGrid lane,
or one that leaves the others' ranges alone, keeps the array, so the rows and columns don't re-render
*/
export function isSegsEqual(segs0: DayTableSeg[], segs1: DayTableSeg[]): boolean {
  return isArraysEqual(segs0, segs1, isSegEqual)
}

function isSegEqual(seg0: any, seg1: any): boolean {
  return isPropsEqualWithFunc(seg0, seg1, isValueEqual)
}

function isValueEqual(val0: any, val1: any): boolean {
  return val0 === val1 || (isMarker(val0) && isMarker(val1) && markersEqual(val0, val1))
}

// TimeGrid's lanes take the part of a drag or resize whose defs are in the lane
function sliceInteraction(
  interaction: EventInteractionState | null,
  eventUiBases: EventUiBases,
  model: DayTableModel,
  lane: DayTableLane,
  dateProfile: DateProfile,
  nextDayThreshold: Duration | null,
) {
  return sliceDayTableInteraction(
    interaction,
    lane.allDayFilter ? (def) => isDefInLane(def, lane) : null,
    eventUiBases, model.daySeries, model.dayCols, lane, dateProfile, nextDayThreshold,
  )
}

/*
The now indicator's segs by column. Memoized: a now tick that doesn't move them, or any other
re-render, gives the columns the same arrays
*/
export function useNowIndicatorSegsByCol(
  nowDate: DateMarker,
  model: DayTableModel,
  dateProfile: DateProfile,
  nextDayThreshold: Duration | null,
  isEnabled: boolean,
): TimeGridRange[][] {
  return useMemo(
    () => organizeSegsByCol(
      isEnabled ? sliceDayTableNowIndicator(nowDate, model, dateProfile, nextDayThreshold) : null,
      model.colCount,
    ),
    [isEnabled, nowDate, model, dateProfile, nextDayThreshold],
  )
}
