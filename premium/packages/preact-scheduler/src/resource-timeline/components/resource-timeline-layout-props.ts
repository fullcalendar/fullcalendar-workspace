import { PlainMs, DateProfile, SlicedProps, SplittableProps, DayRange, ZonedMs } from '@fullcalendar/preact/protected-api'
import { TimelineDateProfile } from '../../timeline/timeline-date-profile'
import { TimelineRange } from '../../timeline/TimelineLaneSlicer'
import type { ProcessedColSpec } from '../col-options'
import { RowModel } from '../rows'

/*
What ResourceTimelineView gives both its layouts, for the screen (ResourceTimelineLayoutNormal, which
is virtualized) and for print (ResourceTimelineLayoutPrint)
*/
export interface ResourceTimelineLayoutProps {
  className?: string
  labelId: string | undefined
  labelStr: string | undefined

  tDateProfile: TimelineDateProfile
  dateProfile: DateProfile
  rowModel: RowModel // with every row for print, collapsed ones too

  nowDate: PlainMs
  nowMs: ZonedMs // exact instant of nowDate
  todayRange: DayRange

  colSpecs: ProcessedColSpec[]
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
