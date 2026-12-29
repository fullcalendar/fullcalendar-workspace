import { PlainMs } from '../datelib/marker'
import { type EventRangeProps } from '../event-segs/event-ranges'
import {
  buildSegLevels,
  convertSegsToWholeSlices,
  groupLaterallyIntersecting,
  compareByAxisOrder,
} from '../seg-placement/kernel'
import { findIntersections } from '../seg-placement/span-math'
import { flatArray } from '../util/array'
import { TimeSlatAxis, slatBoundary, timeToShare } from './time-slat-meta'
import { type TimeGridRange } from '../day-table/time-grid-range'

export type TimeGridEventSeg = TimeGridRange & EventRangeProps

/**
 * A projected copy of a production seg satisfying the kernel's seg
 * requirements: the seg's own fields plus identity and its vertical pixel span
 * (the production seg carries only dates).
 */
type TimeGridSourceSeg = TimeGridEventSeg & {
  key: string
  start: number
  end: number
  orderIndex: number
}

/** One seg's final pixel geometry down the time axis. */
export interface TimeGridSegVertical {
  start: number // pixels
  end: number // pixels
  size: number // pixels
  isShort: boolean
}

/**
 * Projects production's date range onto the slat canvas.
 *
 * This is TimeGrid's production-specific coordinate conversion: it owns hidden
 * days, DST, and `eventMinHeight`. The shared engine consumes only the numbers
 * it produces.
 *
 * The canvas height may be assumed rather than measured — callers substitute
 * `ESTIMATED_SLAT_HEIGHT` so the first paint contains events — in which case
 * they also pass no `eventMinHeight`. A null height still yields no verticals,
 * but no production caller passes one.
 */
export function computeFgSegVerticals(
  segs: (TimeGridRange & Partial<EventRangeProps>)[],
  colDate: PlainMs,
  axis: TimeSlatAxis,
  slatHeight: number | undefined, // in pixels
  eventMinHeight: number | undefined, // in pixels
  eventShortHeight: number, // in pixels
  roundEvents = axis.roundEvents,
): TimeGridSegVertical[] {
  const res: TimeGridSegVertical[] = []

  if (slatHeight != null) {
    const totalHeight = slatHeight * axis.slats.length

    for (const seg of segs) {
      const startMs = seg.startDate - colDate
      const endMs = seg.endDate - colDate
      const inward = seg.eventRange?.ui?.display === 'inverse-background'
      const startFrac = timeToShare(axis, roundEvents ? slatBoundary(axis, startMs, inward ? Math.ceil : Math.floor) : startMs)
      const endFrac = timeToShare(axis, roundEvents && endMs < axis.maxMs
        ? Math.min(axis.maxMs, slatBoundary(axis, endMs, inward ? Math.floor : Math.ceil))
        : endMs)
      const startCoord = startFrac * totalHeight
      let endCoord = endFrac * totalHeight
      let height = endCoord - startCoord

      if (!(roundEvents && inward) && eventMinHeight != null && height < eventMinHeight) {
        height = eventMinHeight
        endCoord = startCoord + height
      }

      res.push({
        start: startCoord,
        end: endCoord,
        size: height,
        isShort: height <= eventShortHeight,
      })
    }
  }

  return res
}

/** One admitted production seg with its normalized horizontal geometry. */
export interface TimeGridSegPlacement {
  seg: TimeGridEventSeg
  segVertical: TimeGridSegVertical
  levelCoord: number
  thickness: number
  stackDepth: number
  hasDeeperCollider: boolean
}

/** One maximal intersecting pixel span of rejected production segs. */
export interface TimeGridSegHiddenGroup {
  key: string
  start: number
  end: number
  segs: TimeGridEventSeg[]
}

/** Production-facing output for one TimeGrid day or resource column. */
export interface TimeGridSegPlacementResult {
  /** Admitted segs in temporal-start then resolved-event-order DOM order. */
  placements: TimeGridSegPlacement[]
  /** Overlay more-link data in vertical pixel coordinates. */
  hiddenGroups: TimeGridSegHiddenGroup[]
}

/**
 * Adapts production TimeGrid segs to and from the shared placement engine.
 *
 * The caller owns vertical geometry: `segVerticals` already incorporates
 * clipping, and `eventMinHeight` too once the slat height is measured — the
 * caller withholds that floor while the height is only assumed. Any missing
 * entry is excluded. The engine owns only admission and normalized horizontal
 * placement. `slotEventOverlap` remains a final CSS concern, and mirrors
 * deliberately stay outside this normal-event admission path.
 */
export function buildTimeGridSegPlacements(
  segs: TimeGridEventSeg[],
  segVerticals: TimeGridSegVertical[],
  eventOrderStrict?: boolean,
  eventMaxStack?: number,
): TimeGridSegPlacementResult {
  const sourceSegs: TimeGridSourceSeg[] = []
  const segVerticalBySeg = new Map<TimeGridEventSeg, TimeGridSegVertical>()

  for (let orderIndex = 0; orderIndex < segs.length; orderIndex += 1) {
    const seg = segs[orderIndex]
    const segVertical = segVerticals[orderIndex]

    if (segVertical) {
      const sourceSeg: TimeGridSourceSeg = {
        ...seg,
        key: seg.eventRange.instance.instanceId,
        start: segVertical.start,
        end: segVertical.end,
        orderIndex,
      }
      sourceSegs.push(sourceSeg)
      segVerticalBySeg.set(sourceSeg, segVertical)
    }
  }

  const { segLevels, excludedSegs } = buildSegLevels(sourceSegs, eventOrderStrict ?? false, eventMaxStack ?? Infinity)
  const hiddenGroups = groupLaterallyIntersecting(convertSegsToWholeSlices(excludedSegs))

  return {
    placements: positionTimeGridSegs(segLevels, segVerticalBySeg),
    hiddenGroups: hiddenGroups.map(({ key, start, end, hiddenSlices }) => ({
      key,
      start,
      end,
      segs: hiddenSlices.map((slice) => slice.sourceSeg),
    })),
  }
}

/** An event in its level, with what the walk in positionTimeGridSegs finds for it. */
interface TimeGridEntry {
  sourceSeg: TimeGridSourceSeg
  start: number
  end: number
  level: number
  farLevel: number // the shallowest deeper level holding an event it overlaps
  group: TimeGridGroup
}

/** Events connected by overlaps, directly or through others. */
interface TimeGridGroup {
  levelCount: number
  mergedInto?: TimeGridGroup
}

/**
 * Turns levels into columns, in DOM order (start, then event order).
 *
 * Events connected by overlaps share equal-width columns: as many as their
 * deepest level needs. Each event then widens through the deeper columns until
 * the first one holding an event it overlaps. Keep the level intersection
 * search here. A sweep over start times groups zero-height events differently.
 */
function positionTimeGridSegs(
  levels: readonly (readonly TimeGridSourceSeg[])[],
  segVerticalBySeg: ReadonlyMap<TimeGridEventSeg, TimeGridSegVertical>,
): TimeGridSegPlacement[] {
  const entryLevels = levels.map((sourceSegs, level) =>
    sourceSegs.map((sourceSeg): TimeGridEntry => ({
      sourceSeg,
      start: sourceSeg.start,
      end: sourceSeg.end,
      level,
      farLevel: Infinity,
      group: { levelCount: level + 1 },
    })),
  )
  const entries = flatArray(entryLevels)

  for (const entry of entries) {
    for (let level = entry.level + 1; level < levels.length; level += 1) {
      for (const collider of findIntersections(entryLevels[level], entry)) {
        const group = findGroup(entry.group)
        const colliderGroup = findGroup(collider.group)

        entry.farLevel = Math.min(entry.farLevel, level)

        if (colliderGroup !== group) {
          colliderGroup.mergedInto = group
          group.levelCount = Math.max(group.levelCount, colliderGroup.levelCount)
        }
      }
    }
  }

  return entries.sort(compareByAxisOrder).map(({ sourceSeg, level, farLevel, group }) => {
    const { levelCount } = findGroup(group)

    return {
      seg: sourceSeg,
      segVertical: segVerticalBySeg.get(sourceSeg)!,
      levelCoord: level / levelCount,
      thickness: (Math.min(farLevel, levelCount) - level) / levelCount,
      stackDepth: level,
      hasDeeperCollider: farLevel < levelCount,
    }
  })
}

function findGroup(group: TimeGridGroup): TimeGridGroup {
  while (group.mergedInto) {
    // halve the path as it is walked, so a long chain is only long once
    group.mergedInto = group.mergedInto.mergedInto ?? group.mergedInto
    group = group.mergedInto
  }

  return group
}
