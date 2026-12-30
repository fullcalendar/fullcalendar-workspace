import { UniformAxis } from '@fullcalendar/preact/fullgrid/two-axis'
import {
  addDays, asRoughMs, CoordRange, DateProfileGenerator, DateEnv, PlainMs, DateProfile, DateSpan,
  DateValueRange, InitialScroll, multiplyDuration, ScrollTarget, startOfDay, ViewOptionsRefined, ZonedMs,
} from '@fullcalendar/preact/protected-api'
import { TimelineDateProfile } from './timeline-date-profile'
import { Duration } from '@fullcalendar/preact/public-api'
import { computeDateSlotCoverage, computeMsSlotCoverage, projectEdgeTime, shownBefore } from './slot-coverage'
import { TimelineRange } from './TimelineLaneSlicer'

/*
Pixel geometry along the timeline's time axis: slot width, date-to-coordinate, seg horizontals,
and the reverse, coordinate-to-hit
*/

/*
TODO: DRY with computeSlatHeight?
*/
export function computeSlotWidth(
  slatCnt: number,
  slatsPerLabel: number,
  slatMinWidth: number | undefined,
  labelInnerWidth: number | undefined,
  viewportWidth: number | undefined,
): [
  canvasWidth: number | undefined,
  slatWidth: number | undefined,
  slotLiquid: boolean,
] {
  if (!slatCnt) {
    return [0, undefined, false]
  }
  if (labelInnerWidth == null || viewportWidth == null) {
    return [undefined, undefined, false]
  }

  if (slatMinWidth == null) {
    slatMinWidth = Math.ceil((labelInnerWidth + 1) / slatsPerLabel)
  }

  const slatTryWidth = viewportWidth / slatCnt
  let slotLiquid: boolean
  let slatWidth: number

  if (slatTryWidth >= slatMinWidth) {
    slotLiquid = true
    slatWidth = slatTryWidth
  } else {
    slotLiquid = false
    slatWidth = Math.max(slatMinWidth, slatTryWidth)
  }

  return [slatWidth * slatCnt, slatWidth, slotLiquid]
}

/*
`time` has wall-clock semantics (scrollTime: '06:00' targets civil 06:00, even on DST days
where that's not 6 elapsed hours from midnight), hence the civil dateEnv.add.
*/
export function timeToCoord( // pixels
  time: Duration,
  dateEnv: DateEnv,
  dateProfile: DateProfile,
  tDateProfile: TimelineDateProfile,
  slotWidth: number,
): number {
  if (!dateProfile.activeRange) {
    return 0
  }
  let date = dateEnv.add((dateProfile.activeDayRange || dateProfile.activeRange).start, time)

  if (!tDateProfile.isTimeScale) {
    date = startOfDay(date)
  }

  return dateToCoord(date, dateEnv, tDateProfile, slotWidth)
}

// where scrolling to a time puts the time scroller: past the slot's border, unless at the start
export function timeToScrollX(
  time: Duration,
  dateEnv: DateEnv,
  dateProfile: DateProfile,
  tDateProfile: TimelineDateProfile,
  slotWidth: number,
): number {
  const x = timeToCoord(time, dateEnv, dateProfile, tDateProfile, slotWidth)
  return x ? x + 1 : x
}

// Print and virtualization need this render's target before layout effects apply a pending reset.
export function getTimelineScrollTarget(
  timeScroll: InitialScroll<Duration>,
  dateProfile: DateProfile,
  options: ViewOptionsRefined,
): ScrollTarget<Duration> {
  return options.scrollTimeReset && timeScroll.isResetPending(dateProfile)
    ? { logical: options.scrollTime }
    : timeScroll.getTarget()
}

/*
Where a time scroll target puts the time scroller, for code that reads the target while rendering,
with that render's measurements. undefined for a time while the slot width is unknown
*/
export function computeTimelineScrollX(
  target: ScrollTarget<Duration>,
  dateEnv: DateEnv,
  dateProfile: DateProfile,
  tDateProfile: TimelineDateProfile,
  slotWidth: number | undefined,
  maxHScroll: number | undefined,
): number | undefined {
  return clampScrollX(
    'logical' in target
      ? (slotWidth != null ? timeToScrollX(target.logical, dateEnv, dateProfile, tDateProfile, slotWidth) : undefined)
      : target.position.x,
    maxHScroll,
  )
}

/*
When the canvas fits without scrolling, scrollTo() is a no-op that fires no scroll event, so an
uncapped scroll would linger in the target, and print would clip the leading slots (#8093)
*/
export function clampScrollX(x: number | undefined, maxHScroll: number | undefined): number | undefined {
  return (x != null && maxHScroll != null) ? Math.min(maxHScroll, x) : x
}

export function dateToCoord( // pixels
  date: PlainMs,
  dateEnv: DateEnv,
  tDateProfile: TimelineDateProfile,
  slotWidth: number,
): number {
  if (tDateProfile.isTimeScale) {
    return computeMsSlotCoverage(dateEnv.zone.toZoned(date), tDateProfile) * slotWidth
  }

  return computeDateSlotCoverage(date, tDateProfile, dateEnv) * slotWidth
}

export function indicatorCoord(now: ZonedMs, dateEnv: DateEnv, axis: TimelineDateProfile, width: number): number {
  const coverage = axis.isTimeScale
    ? computeMsSlotCoverage(now, axis)
    : computeDateSlotCoverage(projectEdgeTime(dateEnv.zone.toPlain(now), axis), axis, dateEnv)
  return (axis.roundIndicator ? Math.floor(coverage) : coverage) * width
}

/**
 * Projects one seg onto the slot axis, as a range rather than a span.
 *
 * Both endpoints come from the projection. That matters because placement
 * compares one seg's `end` against the next seg's `start` with no tolerance,
 * and deriving an end as `start + size` does not agree bit-for-bit with a
 * projected one: `(s - c) + (e - s)` can land an ulp above `e - c` even though
 * they are algebraically equal. That is enough to read two abutting events as
 * overlapping and spend a whole extra level on them — measurably, for roughly
 * one adjacency in 250 at ordinary liquid slot widths.
 *
 * A projected end is trustworthy because projection is deterministic: the same
 * instant through the projection twice is bit-identical, so an end taken from it
 * equals the neighbor's start exactly. Returning no `size` is deliberate — it
 * leaves nothing to rebuild an end from. Callers wanting a CSS width take
 * `end - start`, where an ulp cannot render anyway.
 *
 * The one derived endpoint is a seg stretched to `segMinWidth`, which has no
 * projected end to keep.
 */
export function computeSegHorizontals(
  seg: TimelineRange,
  segMinWidth: number | undefined,
  dateEnv: DateEnv,
  tDateProfile: TimelineDateProfile,
  slotWidth: number,
  clipStart = 0, // uses it as a new origin!
  clipEnd = Infinity,
  rounding: 'out' | 'in' | 'none' = 'out',
): CoordRange | undefined {
  // Round before multiplying by the pixel width. A shared boundary must stay exact.
  const startSlot = seg.startMs != null
    ? computeMsSlotCoverage(seg.startMs, tDateProfile)
    : computeDateSlotCoverage(seg.startDate, tDateProfile, dateEnv)
  const endSlot = seg.endMs != null
    ? computeMsSlotCoverage(seg.endMs, tDateProfile)
    : computeDateSlotCoverage(seg.endDate, tDateProfile, dateEnv)
  const round = tDateProfile.slotPrecision === 'slot' && rounding !== 'none'
  const inward = rounding === 'in'
  // A complement only shrinks at an event edge. Keep partial slots at the view's own limits.
  const bounds = tDateProfile.dayBounds
  const roundStart = round && !(inward && bounds && seg.startDate === bounds.start)
  const roundEnd = round && !(inward && bounds && seg.endDate === bounds.end)
  let startCoord = (roundStart ? (inward ? Math.ceil : Math.floor)(startSlot) : startSlot) * slotWidth
  let endCoord = (roundEnd ? (inward ? Math.floor : Math.ceil)(endSlot) : endSlot) * slotWidth

  startCoord = Math.max(startCoord, clipStart)
  endCoord = Math.min(endCoord, clipEnd)

  if (startCoord < endCoord) {
    const start = startCoord - clipStart
    let end = endCoord - clipStart

    if (segMinWidth && end - start < segMinWidth) {
      end = start + segMinWidth
    }

    return { start, end }
  }
}

export interface TimelineHitData {
  slatIndex: number
  dateSpan: DateSpan
  rect: {
    left: number
    right: number
  }
}

/*
Builds the horizontal geometry and exact date span shared by both timeline hit systems.
*/
export function computeTimelineHitData(
  positionLeft: number,
  canvasWidth: number,
  slotWidth: number,
  isRtl: boolean,
  tDateProfile: TimelineDateProfile,
  dateEnv: DateEnv,
  generator: DateProfileGenerator,
): TimelineHitData | null {
  const x = isRtl ? canvasWidth - positionLeft : positionLeft
  const axis = new UniformAxis(tDateProfile.slots.length, slotWidth)
  const hit = axis.hit(x)
  if (!hit) {
    return null
  }
  const slatIndex = hit.index
  const slatLeft = axis.edge(slatIndex)
  const snap = slotToSnap(slatIndex, hit.fraction, tDateProfile, generator, dateEnv)
  if (!snap) {
    return null
  }

  const snapWidth = slotWidth / snap.of
  const startCoord = slatLeft + snapWidth * snap.start
  const endCoord = startCoord + snapWidth * (snap.end - snap.start)
  const left = isRtl ? canvasWidth - endCoord : startCoord
  const right = isRtl ? canvasWidth - startCoord : endCoord

  return {
    slatIndex,
    dateSpan: {
      ...snap.range,
      allDay: !tDateProfile.isTimeScale,
    },
    rect: { left, right },
  }
}

export interface TimelineSnap {
  range: DateValueRange
  start: number
  end: number
  of: number
}

// The date span under the pointer and its corresponding fraction of the slot.
export function slotToSnap(
  index: number,
  fraction: number,
  axis: TimelineDateProfile,
  generator: DateProfileGenerator,
  dateEnv: DateEnv,
): TimelineSnap | null {
  const { snapDuration, snapsPerSlot, dayBounds: bounds } = axis
  const slot = axis.slots[index]
  if (!slot || bounds === null) {
    return null
  }
  let step = Math.floor(fraction * snapsPerSlot)
  const cell = { start: step, end: step + 1, of: snapsPerSlot }
  if (slot.range) {
    const snapMs = asRoughMs(snapDuration)
    const rawStart = slot.range.start + step * snapMs
    let start = rawStart as ZonedMs
    const rawEnd = Math.min(rawStart + snapMs, slot.range.end) as ZonedMs
    let end = rawEnd
    if (bounds) {
      start = Math.max(start, dateEnv.zone.toZoned(bounds.start)) as ZonedMs
      end = Math.min(end, dateEnv.zone.toZoned(bounds.end)) as ZonedMs
      if (start !== rawStart || end !== rawEnd) {
        cell.start = (start - slot.range.start) / snapMs
        cell.end = (end - slot.range.start) / snapMs
        if (fraction * snapsPerSlot < cell.start || fraction * snapsPerSlot >= cell.end) {
          return null
        }
      }
    }
    return start < end ? { range: { kind: 'zoned', range: { start, end } }, ...cell } : null
  }

  if (!bounds || slot.activeDate == null) {
    return null
  }

  const { days } = slot
  let start: PlainMs
  let end: PlainMs
  if (days) {
    cell.of = axis.usesVisibleDayGroups ? axis.slotDuration.days : days.length
    const pointed = days[Math.floor(fraction * cell.of)]
    if (pointed == null || pointed < bounds.start || pointed >= bounds.end) {
      return null
    }
    if (axis.usesVisibleDayGroups) {
      const from = Math.floor(fraction * cell.of / snapDuration.days) * snapDuration.days
      start = days[from]
      end = addDays(days[Math.min(from + snapDuration.days, days.length) - 1], 1)
    } else {
      step = Math.floor((pointed - slot.date) / (86400000 * snapDuration.days))
      start = addDays(slot.date, step * snapDuration.days)
      end = addDays(start, snapDuration.days)
    }
  } else {
    start = dateEnv.add(slot.date, multiplyDuration(snapDuration, step))
    end = dateEnv.add(start, snapDuration)
  }

  const cutStart = Math.max(start, bounds.start) as PlainMs
  const cutEnd = Math.min(end, bounds.end, slot.endDate) as PlainMs
  if (days) {
    cell.start = shownBefore(days, cutStart)
    cell.end = shownBefore(days, cutEnd)
  } else if (cutStart !== start || cutEnd !== end) {
    cell.of = 1
    cell.start = computeDateSlotCoverage(cutStart, axis, dateEnv) - index
    cell.end = computeDateSlotCoverage(cutEnd, axis, dateEnv) - index
    if (fraction < cell.start || fraction >= cell.end) {
      return null
    }
  }

  start = cutStart
  while (start < cutEnd && generator.isHiddenDay(start)) {
    start = addDays(start, 1)
  }
  return start < cutEnd ? { range: { kind: 'plain', range: { start, end: cutEnd } }, ...cell } : null
}
