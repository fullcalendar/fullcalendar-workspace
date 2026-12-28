import { asRoughMs, CoordRange, DateEnv, PlainMs, DateProfile, DateSpan, DateValueRange, multiplyDuration, ScrollTarget, startOfDay, ZonedMs } from '@fullcalendar/preact/protected-api'
import { TimelineDateProfile } from './timeline-date-profile'
import { Duration } from '@fullcalendar/preact/public-api'
import { computeDateSnapCoverage, computeMsSlotCoverage } from './slot-coverage'
import { TimelineRange } from './TimelineLaneSlicer'

/*
Pixel geometry along the timeline's time axis: slot width, date-to-coordinate, seg horizontals,
and the reverse, coordinate-to-hit
*/

// undefined until the labels are measured
export function computeSlotMinWidth(slotsPerLabel: number, slotMinWidth: number | undefined, labelInnerWidth: number): number
export function computeSlotMinWidth(
  slotsPerLabel: number,
  slotMinWidth: number | undefined,
  labelInnerWidth: number | undefined,
): number | undefined
export function computeSlotMinWidth(
  slotsPerLabel: number,
  slotMinWidth: number | undefined,
  labelInnerWidth: number | undefined,
): number | undefined {
  return slotMinWidth ??
    (labelInnerWidth != null ? Math.ceil((labelInnerWidth + 1) / slotsPerLabel) : undefined)
}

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
  if (labelInnerWidth == null || viewportWidth == null) {
    return [undefined, undefined, false]
  }

  slatMinWidth = computeSlotMinWidth(slatsPerLabel, slatMinWidth, labelInnerWidth)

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
  let date = dateEnv.add(dateProfile.activeRange.start, time)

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
    return msToCoord(dateEnv.zone.toZoned(date), tDateProfile, slotWidth)
  }

  let snapCoverage = computeDateSnapCoverage(date, tDateProfile, dateEnv)
  let slotCoverage = snapCoverage / tDateProfile.snapsPerSlot
  return slotCoverage * slotWidth
}

// for timed axes only
export function msToCoord( // pixels
  dateMs: ZonedMs,
  tDateProfile: TimelineDateProfile,
  slotWidth: number,
): number {
  return computeMsSlotCoverage(dateMs, tDateProfile) * slotWidth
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
 * instant through `msToCoord` twice is bit-identical, so an end taken from it
 * equals the neighbor's start exactly. Returning no `size` is deliberate — it
 * leaves nothing to rebuild an end from. Callers wanting a CSS width take
 * `end - start`, where an ulp cannot render anyway.
 *
 * The one derived endpoint is a seg stretched to `segMinWidth`, which has no
 * projected end to keep. It never stretches past the end of the axis, where
 * there's no time to show, so a short seg there stays narrower than the minimum.
 */
export function computeSegHorizontals(
  seg: TimelineRange,
  segMinWidth: number | undefined,
  dateEnv: DateEnv,
  tDateProfile: TimelineDateProfile,
  slotWidth: number,
  clipStart = 0, // uses it as a new origin!
  clipEnd = Infinity,
): CoordRange | undefined {
  // segs on timed axes always carry exact instants; whole-day axes position by civil marker
  let startCoord = seg.startMs != null
    ? msToCoord(seg.startMs, tDateProfile, slotWidth)
    : dateToCoord(seg.startDate, dateEnv, tDateProfile, slotWidth)
  let endCoord = seg.endMs != null
    ? msToCoord(seg.endMs, tDateProfile, slotWidth)
    : dateToCoord(seg.endDate, dateEnv, tDateProfile, slotWidth)

  startCoord = Math.max(startCoord, clipStart)
  endCoord = Math.min(endCoord, clipEnd)

  if (startCoord < endCoord) {
    const start = startCoord - clipStart
    let end = endCoord - clipStart

    if (segMinWidth && end - start < segMinWidth) {
      end = Math.max(end, Math.min(start + segMinWidth, tDateProfile.slotCnt * slotWidth - clipStart))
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
): TimelineHitData | null {
  const x = isRtl ? canvasWidth - positionLeft : positionLeft
  const slatIndex = Math.floor(x / slotWidth)
  const slatLeft = slatIndex * slotWidth
  const partial = (x - slatLeft) / slotWidth
  const localSnapIndex = Math.floor(partial * tDateProfile.snapsPerSlot)
  const snap = computeSnapRange(slatIndex, localSnapIndex, tDateProfile, dateEnv)

  if (!snap) {
    return null
  }

  const snapWidth = slotWidth / tDateProfile.snapsPerSlot
  const startCoord = slatIndex * slotWidth + (snapWidth * localSnapIndex)
  const endCoord = startCoord + snapWidth
  const left = isRtl ? canvasWidth - endCoord : startCoord
  const right = isRtl ? canvasWidth - startCoord : endCoord

  return {
    slatIndex,
    dateSpan: {
      ...snap,
      allDay: !tDateProfile.isTimeScale,
    },
    rect: { left, right },
  }
}

/*
The dates of a single snap-cell, for hit-detection: moments on a timed axis, otherwise readings.
Returns null when the snap has no real span (e.g. the tail of a slot truncated by a DST
transition, which renders at full width but represents a shorter real duration).
*/
export function computeSnapRange(
  slatIndex: number,
  localSnapIndex: number, // the snap # relative to start of slat
  tDateProfile: TimelineDateProfile,
  dateEnv: DateEnv,
): DateValueRange | null {
  const { snapDuration } = tDateProfile
  const slot = tDateProfile.slots[slatIndex]

  if (!slot) {
    return null
  }

  if (slot.range) {
    const snapMs = asRoughMs(snapDuration)
    const start = slot.range.start + localSnapIndex * snapMs as ZonedMs
    const end = Math.min(start + snapMs, slot.range.end) as ZonedMs

    return start < end ? { kind: 'zoned', range: { start, end } } : null
  }

  const start = dateEnv.add(slot.date, multiplyDuration(snapDuration, localSnapIndex))

  return { kind: 'plain', range: { start, end: dateEnv.add(start, snapDuration) } }
}
