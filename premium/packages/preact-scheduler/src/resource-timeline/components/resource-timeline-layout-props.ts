import { PlainMs, DateProfile, SlicedProps, SplittableProps, DayRange, ZonedMs } from '@fullcalendar/preact/protected-api'
import { GenericNode } from '../../resource/resource-hierarchy'
import { ResourceEntityExpansions } from '../../resource/store/reducers/resource-entity-expansions'
import { TimelineDateProfile } from '../../timeline/timeline-date-profile'
import { TimelineRange } from '../../timeline/TimelineLaneSlicer'
import { ColSpec } from '../col-options'

/*
What ResourceTimelineView gives both its layouts, screen (ResourceTimelineLayoutNormal) and print
(ResourceTimelineLayoutPrint)
*/
export interface ResourceTimelineLayoutProps {
  className?: string

  tDateProfile: TimelineDateProfile
  dateProfile: DateProfile
  resourceHierarchy: GenericNode[]
  resourceEntityExpansions: ResourceEntityExpansions
  hasNesting: boolean

  nowDate: PlainMs
  nowMs: ZonedMs // exact instant of nowDate
  todayRange: DayRange

  colSpecs: ColSpec[]
  groupColCnt: number
  superHeaderRendering: any

  splitProps: { [key: string]: SplittableProps }
  bgSlicedProps: SlicedProps<TimelineRange>
  hasResourceBusinessHours: boolean

  slotWidth: number | undefined
  timeCanvasWidth: number | undefined
  spreadsheetColWidths: number[] | undefined // measured on screen. print keeps their proportions
  indentWidth: number | undefined
}
