import { describe, expect, it } from 'vitest'
import {
  type DateEnv,
  type PlainMs,
  type ZonedMs,
  groupLaterallyIntersecting,
} from '@fullcalendar/preact/protected-api'
import {
  TimelinePrintHeights,
  buildTimelinePrintLayout,
  buildTimelinePrintPlan,
} from '../../../preact-scheduler/src/timeline/print-adapter'
import {
  buildTimelineSegSources,
  type TimelineEventSeg,
} from '../../../preact-scheduler/src/timeline/seg-placement-adapter'
import {
  type TimelineDateProfile,
} from '../../../preact-scheduler/src/timeline/timeline-date-profile'
import {
  ESTIMATED_SLOT_WIDTH,
  resolveTimelineEventProjectionSizing,
} from '../../../preact-scheduler/src/timeline/slot-estimate'

const MS_PER_HOUR = 60 * 60 * 1000
const MS_PER_DAY = 24 * MS_PER_HOUR
const EMPTY_DATE_ENV = {} as DateEnv

describe('Timeline print adapter', () => {
  it('uses scale-safe projection sizing before slot width is measured', () => {
    expect(resolveTimelineEventProjectionSizing(undefined, 30)).toEqual({
      slotWidth: ESTIMATED_SLOT_WIDTH,
      eventMinWidth: undefined,
    })
    expect(resolveTimelineEventProjectionSizing(60, 30)).toEqual({
      slotWidth: 60,
      eventMinWidth: 30,
    })
  })

  it('preserves logical levels and lateral geometry in print bands', () => {
    const plan = buildTimelinePrintPlan(
      [
        makeTimedSeg('left', 0, 2 * MS_PER_HOUR),
        makeTimedSeg('overlap', MS_PER_HOUR, 3 * MS_PER_HOUR),
        makeTimedSeg('right', 2 * MS_PER_HOUR, 4 * MS_PER_HOUR),
      ],
      EMPTY_DATE_ENV,
      uniformTimedProfile(4),
      60,
      undefined,
      false,
    )
    const layout = buildTimelinePrintLayout(
      plan,
      new Map([
        ['left', 11],
        ['overlap', 13],
        ['right', 17],
      ]),
      new Map(),
    )

    expect(layout.eventBands.map((band) => ({
      levelIndex: band.levelIndex,
      thickness: band.thickness,
      slices: band.slices.map((slice) => ({
        key: slice.sourceSeg.key,
        start: slice.start,
        end: slice.end,
      })),
    }))).toEqual([
      {
        levelIndex: 0,
        thickness: 17,
        slices: [
          { key: 'left', start: 0, end: 120 },
          { key: 'right', start: 120, end: 240 },
        ],
      },
      {
        levelIndex: 1,
        thickness: 13,
        slices: [{ key: 'overlap', start: 60, end: 180 }],
      },
    ])
    expect(layout.moreLinkBand).toBeNull()
  })

  it('uses sparse fallbacks and permits measured bands to grow and shrink', () => {
    const plan = buildTimelinePrintPlan(
      [
        makeTimedSeg('left', 0, 2 * MS_PER_HOUR),
        makeTimedSeg('overlap', MS_PER_HOUR, 3 * MS_PER_HOUR),
        makeTimedSeg('right', 2 * MS_PER_HOUR, 4 * MS_PER_HOUR),
      ],
      EMPTY_DATE_ENV,
      uniformTimedProfile(4),
      60,
    )

    expect(buildTimelinePrintLayout(plan, new Map(), new Map())
      .eventBands.map((band) => band.thickness)).toEqual([20, 20])
    expect(buildTimelinePrintLayout(
      plan,
      new Map([['left', 35]]),
      new Map(),
    ).eventBands.map((band) => band.thickness)).toEqual([35, 20])
    expect(buildTimelinePrintLayout(
      plan,
      new Map([
        ['left', 8],
        ['right', 9],
        ['overlap', 6],
      ]),
      new Map(),
    ).eventBands.map((band) => band.thickness)).toEqual([9, 6])
  })

  it('groups overlapping hides, separates adjacency, and appends one link band', () => {
    const profile = uniformTimedProfile(4)
    const baseSegs = Array.from({ length: 200 }, (_value, index) =>
      makeTimedSeg(`base-${index}`, 0, 4 * MS_PER_HOUR),
    )
    const hiddenOverlapA = makeTimedSeg('hidden-a', 0, 1.5 * MS_PER_HOUR)
    const hiddenOverlapB = makeTimedSeg('hidden-b', MS_PER_HOUR, 2 * MS_PER_HOUR)
    const hiddenAdjacent = makeTimedSeg('hidden-c', 2 * MS_PER_HOUR, 3 * MS_PER_HOUR)
    const plan = buildTimelinePrintPlan(
      [...baseSegs, hiddenOverlapA, hiddenOverlapB, hiddenAdjacent],
      EMPTY_DATE_ENV,
      profile,
      60,
    )
    const hiddenGroups = groupLaterallyIntersecting(plan.hiddenSlices)

    expect(plan.sliceLevels).toHaveLength(200)
    expect(hiddenGroups.flatMap(
      (group) => group.hiddenSlices,
    )).toHaveLength(3)
    expect(hiddenGroups.map((group) => ({
      start: group.start,
      end: group.end,
      segs: group.hiddenSlices.map((slice) => slice.sourceSeg.key),
    }))).toEqual([
      { start: 0, end: 120, segs: ['hidden-a', 'hidden-b'] },
      { start: 120, end: 180, segs: ['hidden-c'] },
    ])

    const fallbackLayout = buildTimelinePrintLayout(
      plan,
      new Map(),
      new Map([[hiddenGroups[0].key, 7]]),
    )
    expect(fallbackLayout.eventBands).toHaveLength(200)
    expect(fallbackLayout.moreLinkBand).toMatchObject({ thickness: 20 })
    expect(fallbackLayout.moreLinkBand?.moreLinkGroups).toHaveLength(2)

    const measuredLayout = buildTimelinePrintLayout(
      plan,
      new Map(),
      new Map([
        [hiddenGroups[0].key, 7],
        [hiddenGroups[1].key, 32],
      ]),
    )
    expect(measuredLayout.eventBands).toHaveLength(200)
    expect(measuredLayout.moreLinkBand?.thickness).toBe(32)
  })

  it('caps mutually overlapping event bands at 200 and groups the remainder', () => {
    const segs = Array.from({ length: 205 }, (_value, index) =>
      makeTimedSeg(`event-${index}`, 0, MS_PER_HOUR),
    )
    const plan = buildTimelinePrintPlan(
      segs,
      EMPTY_DATE_ENV,
      uniformTimedProfile(1),
      60,
    )
    const hiddenGroups = groupLaterallyIntersecting(plan.hiddenSlices)
    const layout = buildTimelinePrintLayout(plan, new Map(), new Map())

    expect(new Set(plan.sliceLevels.flat().map((slice) => slice.sourceSeg.key)))
      .toHaveLength(200)
    expect(hiddenGroups.flatMap(
      (group) => group.hiddenSlices,
    )).toHaveLength(5)
    expect(hiddenGroups).toHaveLength(1)
    expect(new Set(hiddenGroups[0].hiddenSlices.map((slice) =>
      slice.sourceSeg.key,
    ))).toHaveLength(5)
    expect(layout.eventBands).toHaveLength(200)
    expect(layout.moreLinkBand).not.toBeNull()
  })

  it('uses complete production-projected coordinates without viewport clipping', () => {
    const start = Date.UTC(2026, 0, 1)
    const profile = wholeDayProfile(start)
    const dateEnv = {
      countDurationsBetween(axisStart: PlainMs, date: PlainMs) {
        return (date - axisStart) / MS_PER_DAY
      },
    } as Partial<DateEnv> as DateEnv // a stub of the one method used
    const spanning = makeSeg(
      'spanning',
      start,
      start + 3 * MS_PER_DAY,
    )
    const printPlan = buildTimelinePrintPlan(
      [spanning],
      dateEnv,
      profile,
      100,
    )
    const screenClippedSources = buildTimelineSegSources(
      [spanning],
      undefined,
      dateEnv,
      profile,
      100,
      50,
      150,
    )

    expect(printPlan.sliceLevels[0][0]).toMatchObject({
      sourceSeg: { key: 'spanning' },
      start: 0,
      end: 200,
    })
    expect(screenClippedSources[0]).toMatchObject({
      start: 0,
      end: 100,
    })
  })
})

function wholeDayProfile(start: number): TimelineDateProfile {
  return {
    slotDuration: duration({ days: 1 }),
    snapDuration: duration({ days: 1 }),
    snapsPerSlot: 1,
    normalizedRange: {
      start,
      end: start + 3 * MS_PER_DAY,
    },
    snapDiffToIndex: [0, 0.5, 1],
    snapCnt: 2,
    slotCnt: 2,
    isTimeScale: false,
  } as unknown as TimelineDateProfile // only the fields that placement reads
}

function uniformTimedProfile(slotCount: number): TimelineDateProfile {
  return {
    slotDuration: duration({ milliseconds: MS_PER_HOUR }),
    snapDuration: duration({ milliseconds: MS_PER_HOUR }),
    snapsPerSlot: 1,
    slots: Array.from({ length: slotCount }, (_value, index) => ({
      range: { start: index * MS_PER_HOUR, end: (index + 1) * MS_PER_HOUR },
    })),
    isTimeScale: true,
    snapDiffToIndex: [],
    snapCnt: slotCount,
    slotCnt: slotCount,
  } as unknown as TimelineDateProfile // only the fields that placement reads
}

function duration(input: Partial<{
  years: number
  months: number
  days: number
  milliseconds: number
}>): {
  years: number
  months: number
  days: number
  milliseconds: number
} {
  return {
    years: 0,
    months: 0,
    days: 0,
    milliseconds: 0,
    ...input,
  }
}

function makeTimedSeg(
  key: string,
  startMs: number,
  endMs: number,
): TimelineEventSeg {
  return {
    ...makeSeg(key, startMs, endMs),
    startMs: startMs as ZonedMs,
    endMs: endMs as ZonedMs,
  }
}

function makeSeg(
  key: string,
  startDate: number,
  endDate: number,
): TimelineEventSeg {
  return {
    startDate,
    endDate,
    isStart: true,
    isEnd: true,
    eventRange: {
      instance: { instanceId: key },
      range: { start: startDate, end: endDate },
    },
  } as unknown as TimelineEventSeg // only the fields that placement reads
}

it('retains print event heights across band moves but forgets removed links', () => {
  const heights = new TimelinePrintHeights(() => {})
  const event = heights.segHeightRefMap.createRef('a')
  const link = heights.moreLinkHeightRefMap.createRef('link')
  event(35)
  link(15)
  event(null)
  link(null)

  const plan = buildTimelinePrintPlan(
    [makeTimedSeg('a', 0, MS_PER_HOUR)], EMPTY_DATE_ENV, uniformTimedProfile(1), 60, undefined, false,
  )
  expect(heights.segHeightRefMap.current.get('a')).toBe(35)
  expect(heights.buildLayout(plan).eventBands[0].thickness).toBe(35)
  expect(heights.moreLinkHeightRefMap.current.has('link')).toBe(false)
})
