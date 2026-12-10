import {
  type DateEnv,
  type PrintCandidatePlan,
  type PrintEventBand,
  type PrintMoreLinkBand,
  RefMap,
  
  buildPrintEventBands,
  buildPrintMoreLinkBand,
  groupLaterallyIntersecting,
  planPrintDomCandidates,
} from '@fullcalendar/preact/protected-api'
import { type TimelineDateProfile } from './timeline-date-profile'
import {
  type TimelineEventSeg,
  type TimelineSourceSeg,
  buildTimelineSegSources,
} from './seg-placement-adapter'

export interface TimelinePrintLayout {
  eventBands: PrintEventBand<TimelineSourceSeg>[]
  moreLinkBand: PrintMoreLinkBand<TimelineSourceSeg> | null
}

/** Projects complete Timeline geometry and plans print-only DOM candidates. */
export function buildTimelinePrintPlan(
  segs: TimelineEventSeg[],
  dateEnv: DateEnv,
  tDateProfile: TimelineDateProfile,
  slotWidth: number,
  eventMinWidth?: number,
  eventOrderStrict = false,
): PrintCandidatePlan<TimelineSourceSeg> {
  const sourceSegs = buildTimelineSegSources(
    segs,
    eventMinWidth,
    dateEnv,
    tDateProfile,
    slotWidth,
  )
  return planPrintDomCandidates(sourceSegs, eventOrderStrict, false)
}

/** Builds normal-flow event bands and Timeline's one final more-link band. */
export function buildTimelinePrintLayout(
  plan: PrintCandidatePlan<TimelineSourceSeg>,
  printSegHeights: ReadonlyMap<string, number>,
  printMoreLinkHeights: ReadonlyMap<string, number>,
): TimelinePrintLayout {
  return {
    eventBands: buildPrintEventBands(plan.sliceLevels, printSegHeights),
    moreLinkBand: buildPrintMoreLinkBand(
      groupLaterallyIntersecting(plan.hiddenSlices),
      printMoreLinkHeights,
    ),
  }
}

/**
 * The measurement half of Timeline print, shared by the standalone lane and
 * the resource row.
 *
 * Both renderers mount the same wrappers against the same two maps, so the
 * ownership rules live here once. Event wrappers ignore deletes because a
 * source can change bands when `slotWidth` changes, and a departing wrapper's
 * removal must not clobber the arriving wrapper's live entry.
 */
export class TimelinePrintHeights {
  readonly segHeightRefMap: RefMap<string, number>
  readonly moreLinkHeightRefMap: RefMap<string, number>

  // `onChange` runs on every change. batch it, as with useAfterSize
  constructor(onChange: () => void) {
    this.segHeightRefMap = new RefMap<string, number>(onChange, true)
    this.moreLinkHeightRefMap = new RefMap<string, number>(onChange)
  }

  buildLayout(plan: PrintCandidatePlan<TimelineSourceSeg>): TimelinePrintLayout {
    return buildTimelinePrintLayout(
      plan,
      this.segHeightRefMap.current,
      this.moreLinkHeightRefMap.current,
    )
  }
}
