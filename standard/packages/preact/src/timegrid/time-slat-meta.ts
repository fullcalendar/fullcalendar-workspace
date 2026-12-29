import { Duration, createDuration, asRoughMs, addDurations, wholeDivideDurations } from '../datelib/duration'
import { formatIsoTimeString } from '../datelib/formatting-utils'
import { PlainMs, markerKey } from '../datelib/marker'
import { DateEnv } from '../datelib/env'

export interface TimeSlatMeta {
  date: PlainMs
  time: Duration
  key: string
  isoTimeStr: string
  isLabeled: boolean
  isFirst: boolean
}

// potential nice values for the slot-duration and interval-duration
// from largest to smallest
const STOCK_SUB_DURATIONS = [
  { hours: 1 },
  { minutes: 30 },
  { minutes: 15 },
  { seconds: 30 },
  { seconds: 15 },
]

export function buildSlatMetas(
  slotMinTime: Duration,
  slotMaxTime: Duration,
  explicitLabelInterval: Duration | null,
  slotDuration: Duration,
  dateEnv: DateEnv,
) {
  let dayStart = 0 as PlainMs
  let slatTime = slotMinTime
  let slatIterator = createDuration(0)
  let labelInterval = explicitLabelInterval || computeLabelInterval(slotDuration)
  let metas: TimeSlatMeta[] = []
  let i = 0

  while (asRoughMs(slatTime) < asRoughMs(slotMaxTime)) {
    let date = dateEnv.add(dayStart, slatTime)
    let isLabeled = wholeDivideDurations(slatIterator, labelInterval) !== null

    metas.push({
      date,
      time: slatTime,
      key: markerKey(date), // we can't use the isoTimeStr for uniqueness when minTime/maxTime beyone 0h/24h
      isoTimeStr: formatIsoTimeString(date),
      isLabeled,
      isFirst: i === 0,
    })

    slatTime = addDurations(slatTime, slotDuration)
    slatIterator = addDurations(slatIterator, slotDuration)
    i += 1
  }

  return metas
}

// Computes an automatic value for slotHeaderInterval
function computeLabelInterval(slotDuration) {
  let i
  let labelInterval
  let slotsPerLabel

  // find the smallest stock label interval that results in more than one slots-per-label
  for (i = STOCK_SUB_DURATIONS.length - 1; i >= 0; i -= 1) {
    labelInterval = createDuration(STOCK_SUB_DURATIONS[i])
    slotsPerLabel = wholeDivideDurations(labelInterval, slotDuration)
    if (slotsPerLabel !== null && slotsPerLabel > 1) {
      return labelInterval
    }
  }

  return slotDuration // fall back
}

// `TimeGridAxis` is taken: the axis column's measurements, in useTimeGridAxis.ts
export interface TimeSlatAxis {
  minMs: number // asRoughMs of slotMinTime and slotMaxTime, as today
  maxMs: number
  slotMs: number
  snapMs: number
  snapsPerSlot: number
  slats: TimeSlatMeta[]
  roundEvents: boolean
  roundIndicator: boolean
}

export function buildTimeSlatAxis(
  slats: TimeSlatMeta[], // from buildSlatMetas, memoized on its own as today
  slotMinTime: Duration,
  slotMaxTime: Duration,
  slotDuration: Duration,
  snapDuration: Duration | null,
  roundEvents = false,
  roundIndicator = false,
): TimeSlatAxis {
  const snapsPerSlot = (snapDuration && wholeDivideDurations(slotDuration, snapDuration)) || 1
  const slotMs = asRoughMs(slotDuration)

  return {
    minMs: asRoughMs(slotMinTime),
    maxMs: asRoughMs(slotMaxTime),
    slotMs,
    snapMs: slotMs / snapsPerSlot,
    snapsPerSlot,
    slats,
    roundEvents,
    roundIndicator,
  }
}

// The share of the slats' height that comes before a time of day.
export function timeToShare(axis: TimeSlatAxis, timeMs: number): number {
  let frac = (timeMs - axis.minMs) / (axis.slats.length * axis.slotMs)

  frac = Math.max(0, frac)
  frac = Math.min(1, frac)

  return frac
}

export function indicatorShare(axis: TimeSlatAxis, timeMs: number): number {
  return timeToShare(axis, axis.roundIndicator ? slatBoundary(axis, timeMs, Math.floor) : timeMs)
}

export function slatBoundary(axis: TimeSlatAxis, timeMs: number, round: (n: number) => number): number {
  return axis.minMs + round((timeMs - axis.minMs) / axis.slotMs) * axis.slotMs
}

export interface TimeGridSnap {
  startMs: number // its times, from the day's start
  endMs: number
  index: number // which snap of its slat
}

export function slatToSnap(axis: TimeSlatAxis, slatIndex: number, fraction: number): TimeGridSnap | null {
  const { minMs, maxMs, slotMs, snapMs, snapsPerSlot } = axis
  const index = Math.floor(fraction * snapsPerSlot) // from the fraction alone, as today
  const startMs = minMs + (slatIndex * snapsPerSlot + index) * snapMs

  // nothing to pick above the first slat, in a snap that starts at or past slotMaxTime,
  // or in the unused part of a last slat
  if (slatIndex < 0 || startMs >= maxMs || fraction >= (maxMs - (minMs + slatIndex * slotMs)) / slotMs) {
    return null
  }

  return { startMs, endMs: Math.min(startMs + snapMs, maxMs), index }
}
