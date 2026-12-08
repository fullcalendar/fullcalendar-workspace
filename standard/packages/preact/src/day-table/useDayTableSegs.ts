import { DateMarker, Duration } from '@full-ui/headless-calendar'
import { useMemo, useState } from 'react'
import { DateProfile } from '../date-profile/DateProfileGenerator'
import { CalendarContext } from '../context/CalendarContext'
import { EventStore } from '../events/event-store'
import { DateSpan } from '../events/date-span'
import { EventUi, EventUiBases, buildSectionEventUiBases } from '../events/event-ui'
import { EventInteractionState } from '../interactions/event-interaction-state'
import { memoize } from '../util/memoize'
import { isPropsEqualWithFunc, mapHash } from '../util/object'
import { isArraysEqual } from '../util/array'
import { TimeGridRange, organizeSegsByCol } from './time-grid-range'
import { SliceableProps, SlicedProps } from '../event-segs/Slicer'
import { DayCol, DayTableModel } from './model'
import { DaySeries } from './day-series'
import { DayTableKeying, DayTableLane, isPassthroughLane, isSpanInLane } from './keying'
import {
  DayTableRange,
  DayTableSeg,
  resolveDayTableEventSelection,
  sliceDayTableBusinessHours,
  sliceDayTableDateSelection,
  sliceDayTableEvents,
  sliceDayTableInteraction,
} from './slice-ranges'
import { getDayTableSegTransform, projectDayTableInteraction, projectDayTableSegs } from './project-segs'
import { sliceDayTableNowIndicator } from './now-indicator'
import { EventRangeReuse, createEventRangeReuse } from './range-reuse'

/*
A day-table lane's segs (DayGrid's table, or one of TimeGrid's two lanes), in the model's view columns:
sliced per key in date coordinates (slice-ranges.ts), then projected onto the columns (project-segs.ts).
Each category reslices when any of its inputs change, the keying and the model included, but the events
keep their eventRange objects while their event and UI don't change (range-reuse.ts). The date
selection's range is fabricated (new ids), so it's sliced apart from the model and the keying: a
resource renamed keeps it, and the select mirror keyed by its instance id
*/
export function useDayTableSegs<R extends DayTableRange>(
  props: SliceableProps,
  keying: DayTableKeying,
  model: DayTableModel,
  lane: DayTableLane,
  dateProfile: DateProfile,
  nextDayThreshold: Duration | null,
  context: CalendarContext,
): SlicedProps<R> {
  const [caches] = useState(createDayTableSegCaches)
  const { daySeries, dayCols } = model
  const { eventStore, eventUiBases, dateSelection } = props
  const events = caches.events(eventStore, eventUiBases, keying, model, lane, dateProfile, nextDayThreshold)

  let dateSelectionKey = dateSelection && isSpanInLane(dateSelection, lane)
    ? keying.keyForDateSpan(dateSelection)
    : null

  if (dateSelectionKey && keying.keys.indexOf(dateSelectionKey) === -1) {
    dateSelectionKey = null // a key that doesn't participate (a resource gone, or the resourceless fallback)
  }
  const dateSelectionSegs = caches.dateSelection(
    dateSelectionKey === null ? null : dateSelection,
    eventUiBases,
    dateSelectionKey === null ? undefined : keying.uiByKey[dateSelectionKey],
    daySeries, dayCols, lane, dateProfile, nextDayThreshold, context,
  )

  return {
    fgEventSegs: caches.fg(events.fg) as any,
    bgEventSegs: caches.bg(events.bg) as any,
    businessHourSegs: caches.businessHours(props.businessHours, keying, model, lane, dateProfile, nextDayThreshold, context) as any,
    dateSelectionSegs: caches.projectDateSelection(dateSelectionSegs, dateSelectionKey, keying, model, lane) as any,
    eventDrag: caches.eventDrag(props.eventDrag, eventUiBases, keying, model, lane, dateProfile, nextDayThreshold),
    eventResize: caches.eventResize(props.eventResize, eventUiBases, keying, model, lane, dateProfile, nextDayThreshold),
    eventSelection: keying.keylessRules.eventSelection === 'passthrough'
      ? props.eventSelection
      : caches.eventSelection(props.eventSelection, eventStore, keying.keys, keying.keysForEventDef, lane),
  }
}

function createDayTableSegCaches() {
  const reuse = createEventRangeReuse()

  return {
    events: memoize((...args: SliceEventsArgs) => sliceEvents(...args, reuse)),
    fg: memoize(passSegs, isSegsEqual),
    bg: memoize(passSegs, isSegsEqual),
    businessHours: memoize(sliceBusinessHours),
    dateSelection: memoize(sliceDateSelection),
    projectDateSelection: memoize(projectDateSelection),
    eventDrag: memoize(sliceInteraction),
    eventResize: memoize(sliceInteraction),
    eventSelection: memoize(resolveDayTableEventSelection),
  }
}

/*
A reslice that gives a category the same segs (an event added to the other TimeGrid lane, or elsewhere
when the events keep their ranges) keeps the previous array, so the rows and columns don't re-render
*/
function passSegs(segs: DayTableSeg[]): DayTableSeg[] {
  return segs
}

function isSegsEqual(segs0: DayTableSeg[], segs1: DayTableSeg[]): boolean {
  return isArraysEqual(segs0, segs1, isSegEqual)
}

// TimeGrid segs carry new dates on every slicing
function isSegEqual(seg0: any, seg1: any): boolean {
  return isPropsEqualWithFunc(seg0, seg1, isValueEqual)
}

function isValueEqual(val0: any, val1: any): boolean {
  return val0 === val1 || (val0 instanceof Date && val1 instanceof Date && val0.valueOf() === val1.valueOf())
}

type SliceEventsArgs = [
  eventStore: EventStore,
  eventUiBases: EventUiBases,
  keying: DayTableKeying,
  model: DayTableModel,
  lane: DayTableLane,
  dateProfile: DateProfile,
  nextDayThreshold: Duration | null,
]

function sliceEvents(
  eventStore: EventStore,
  eventUiBases: EventUiBases,
  keying: DayTableKeying,
  model: DayTableModel,
  lane: DayTableLane,
  dateProfile: DateProfile,
  nextDayThreshold: Duration | null,
  reuse: EventRangeReuse,
) {
  const keys = getKeys(keying)
  const segsByKey = sliceDayTableEvents(
    eventStore,
    keys,
    buildBasesByKey(keys, keying, eventUiBases),
    keying.keysForEventDef,
    model.daySeries,
    model.dayCols,
    lane,
    dateProfile,
    nextDayThreshold,
  )
  const transform = getDayTableSegTransform(lane)

  reuse(segsByKey, eventUiBases, keying.uiByKey)

  return {
    fg: projectDayTableSegs(mapHash(segsByKey, (segs) => segs.fg), model, keying, 'fg', transform),
    bg: projectDayTableSegs(mapHash(segsByKey, (segs) => segs.bg), model, keying, 'bg', transform),
  }
}

function sliceBusinessHours(
  businessHours: EventStore,
  keying: DayTableKeying,
  model: DayTableModel,
  lane: DayTableLane,
  dateProfile: DateProfile,
  nextDayThreshold: Duration | null,
  context: CalendarContext,
): DayTableSeg[] {
  const segsByKey: { [key: string]: DayTableSeg[] } = {}

  for (let key of getKeys(keying)) {
    segsByKey[key] = sliceDayTableBusinessHours(
      keying.businessHoursByKey[key] || businessHours,
      model.daySeries, model.dayCols, lane, dateProfile, nextDayThreshold, context,
    )
  }

  return projectDayTableSegs(segsByKey, model, keying, 'businessHours', getDayTableSegTransform(lane))
}

// in date coordinates, under its key's UI
function sliceDateSelection(
  dateSelection: DateSpan | null,
  eventUiBases: EventUiBases,
  keyUi: EventUi | undefined,
  daySeries: DaySeries,
  dayCols: DayCol[],
  lane: DayTableLane,
  dateProfile: DateProfile,
  nextDayThreshold: Duration | null,
  context: CalendarContext,
): DayTableSeg[] {
  return sliceDayTableDateSelection(
    dateSelection,
    buildSectionEventUiBases(eventUiBases, keyUi),
    daySeries, dayCols, lane, dateProfile, nextDayThreshold, context,
  )
}

function projectDateSelection(
  segs: DayTableSeg[],
  key: string | null,
  keying: DayTableKeying,
  model: DayTableModel,
  lane: DayTableLane,
): DayTableSeg[] {
  const segsByKey: { [key: string]: DayTableSeg[] } = {}

  for (let otherKey of getKeys(keying)) {
    segsByKey[otherKey] = otherKey === key ? segs : []
  }

  return projectDayTableSegs(segsByKey, model, keying, 'dateSelection', getDayTableSegTransform(lane))
}

function sliceInteraction(
  interaction: EventInteractionState | null,
  eventUiBases: EventUiBases,
  keying: DayTableKeying,
  model: DayTableModel,
  lane: DayTableLane,
  dateProfile: DateProfile,
  nextDayThreshold: Duration | null,
) {
  if (!interaction) {
    return null
  }

  const isPassthrough = isPassthroughLane(keying, lane)
  const basesByKey = buildBasesByKey(getKeys(keying), keying, eventUiBases)

  return projectDayTableInteraction(
    mapHash(basesByKey, (bases, key) => sliceDayTableInteraction(
      interaction, key, bases, keying.keysForEventDef, isPassthrough,
      model.daySeries, model.dayCols, lane, dateProfile, nextDayThreshold,
    )),
    model,
    keying,
    getDayTableSegTransform(lane),
  )
}

// the participating keys, then the keyless ''
function getKeys(keying: DayTableKeying): string[] {
  return keying.keys.concat([''])
}

// each key's event UI bases: the view's, plus the key's UI (a resource's) as sectionUi
function buildBasesByKey(
  keys: string[],
  keying: DayTableKeying,
  eventUiBases: EventUiBases,
): { [key: string]: EventUiBases } {
  const basesByKey: { [key: string]: EventUiBases } = {}

  for (let key of keys) {
    basesByKey[key] = buildSectionEventUiBases(eventUiBases, keying.uiByKey[key])
  }

  return basesByKey
}

/*
The now indicator's segs by view column. Memoized: a now tick that doesn't move them, or any other
re-render, gives the columns the same arrays
*/
export function useNowIndicatorSegsByCol(
  nowDate: DateMarker,
  model: DayTableModel,
  keying: DayTableKeying,
  dateProfile: DateProfile,
  nextDayThreshold: Duration | null,
  datesAboveResources: boolean,
  isEnabled: boolean,
): TimeGridRange[][] {
  return useMemo(
    () => organizeSegsByCol(
      isEnabled
        ? sliceDayTableNowIndicator(nowDate, model, keying, dateProfile, nextDayThreshold, datesAboveResources)
        : null,
      model.colCount,
    ),
    [isEnabled, nowDate, model, keying, dateProfile, nextDayThreshold, datesAboveResources],
  )
}
