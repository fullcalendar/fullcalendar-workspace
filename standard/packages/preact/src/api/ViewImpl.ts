import { getPublicActiveRange } from '../date-profile/DateProfileGenerator'
import { DateEnv } from '../datelib/env'
import { DateTimeRangeFormatPartWithWeek } from '../datelib/formatting-interface'
import { CalendarData } from '../store/data-types'
import { CalendarApi } from './CalendarApi'
import { ViewApi } from './ViewApi'
import { CALENDAR_DATA_OPTION_REFINERS } from '../options/options'

// always represents the current view. otherwise, it'd need to change value every time date changes
export class ViewImpl implements ViewApi {
  constructor(
    public type: string,
    private getCurrentData: () => CalendarData,
    public dateEnv: DateEnv, // for sliceEvents
  ) {
  }

  get calendar(): CalendarApi {
    return this.getCurrentData().calendarApi
  }

  get title(): string {
    return this.getCurrentData().viewTitle
  }

  get titleParts(): DateTimeRangeFormatPartWithWeek[] {
    return this.getCurrentData().viewTitleParts
  }

  get activeStart(): Date {
    return this.dateEnv.toDate(getPublicActiveRange(this.getCurrentData().dateProfile).start)
  }

  get activeEnd(): Date {
    return this.dateEnv.toDate(getPublicActiveRange(this.getCurrentData().dateProfile).end)
  }

  get currentStart(): Date {
    return this.dateEnv.toDate(this.getCurrentData().dateProfile.currentRange.start)
  }

  get currentEnd(): Date {
    return this.dateEnv.toDate(this.getCurrentData().dateProfile.currentRange.end)
  }

  getOption(name: string): any {
    let { options, pluginHooks, calendarApi } = this.getCurrentData()

    // the data options (`events`...) aren't refined into the view's options: as given to the calendar
    if (CALENDAR_DATA_OPTION_REFINERS[name] || pluginHooks.dataOptionRefiners[name]) {
      return calendarApi.getOption(name as any)
    }

    return options[name]
  }
}
