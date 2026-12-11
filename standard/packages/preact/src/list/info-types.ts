import { ViewApi } from '../api/ViewApi'
import type { DateTimeFormatPartWithWeek } from '../datelib/formatting-interface'
import type { DateMeta } from '../date-profile/date-meta'
export interface ListDayInfo extends DateMeta {
  isFirst: boolean
  isLast: boolean
  view: ViewApi
}

export interface ListDayHeaderInfo extends DateMeta {
  view: ViewApi
}
export interface ListDayEventsInfo extends DateMeta {
  view: ViewApi
}

export interface ListDayHeaderInnerInfo extends DateMeta {
  text: string
  textParts: DateTimeFormatPartWithWeek[]
  weekdayText: string
  dayNumberText: string
  monthText: string
  hasNavLink: boolean
  level: number // 0 for listDayFormat, 1 for listDayAltFormat
  view: ViewApi
}
