import { DateEnv } from '../../datelib/env'
import { PlainMs } from '../../datelib/marker'
import { Action } from '../actions'
import { CalendarOptionsRefined } from '../../options/options'
import { CalendarNowManager } from '../../now/CalendarNowManager'

export function reduceCurrentDate(currentDate: PlainMs, action: Action) {
  switch (action.type) {
    case 'CHANGE_DATE':
      return action.dateMarker ?? currentDate // null if the input was invalid
    default:
      return currentDate
  }
}

// should be initialized once and stay constant
// this will change too
export function getInitialDate(
  options: CalendarOptionsRefined,
  dateEnv: DateEnv,
  nowManager: CalendarNowManager,
): PlainMs {
  let { initialDate } = options

  return (initialDate != null ? dateEnv.createMarker(initialDate) : null) ?? nowManager.getDateMarker()
}
