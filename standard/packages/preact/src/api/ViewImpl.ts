import { DateEnv, DateTimeRangeFormatPartWithWeek } from '@full-ui/headless-calendar'
import { CalendarData } from '../store/data-types'
import { CalendarApi } from './CalendarApi'
import { ViewApi } from './ViewApi'

// always represents the current view. otherwise, it'd need to change value every time date changes
export class ViewImpl implements ViewApi {
  constructor(
    public type: string,
    private getCurrentData: () => CalendarData,
    private dateEnv: DateEnv,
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
    return this.dateEnv.toDate(this.getCurrentData().dateProfile.activeRange.start)
  }

  get activeEnd(): Date {
    return this.dateEnv.toDate(this.getCurrentData().dateProfile.activeRange.end)
  }

  get currentStart(): Date {
    return this.dateEnv.toDate(this.getCurrentData().dateProfile.currentRange.start)
  }

  get currentEnd(): Date {
    return this.dateEnv.toDate(this.getCurrentData().dateProfile.currentRange.end)
  }

  getOption(name: string): any {
    let { options, calendarApi } = this.getCurrentData() // the view-specific options

    // the data options (`events`...) aren't refined into them: as given to the calendar
    return name in options ? options[name] : calendarApi.getOption(name as any)
  }
}
