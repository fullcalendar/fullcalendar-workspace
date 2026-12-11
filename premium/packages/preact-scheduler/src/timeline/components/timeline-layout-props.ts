import { DateMarker, DateProfile, SlicedProps, DayRange } from '@fullcalendar/preact/protected-api'
import { TimelineDateProfile } from '../timeline-date-profile'
import { TimelineRange } from '../TimelineLaneSlicer'

// what TimelineView gives both its layouts, screen (TimelineLayoutNormal) and print (TimelineLayoutPrint)
export interface TimelineLayoutProps {
  className?: string
  dateProfile: DateProfile
  tDateProfile: TimelineDateProfile
  nowDate: DateMarker
  nowMs: number
  todayRange: DayRange
  slicedProps: SlicedProps<TimelineRange>
  canvasWidth: number | undefined
  slotWidth: number | undefined
}
