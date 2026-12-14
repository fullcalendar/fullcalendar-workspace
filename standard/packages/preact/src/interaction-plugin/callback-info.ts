import { ViewApi } from '../api/ViewApi'
import { EventApi } from '../api/EventApi'
import type { DatePointApi } from '../events/date-span'
import type { DateSpan } from '../events/date-span'
import { buildRangeApi } from '../events/date-span'
import type { CalendarContext } from '../context/CalendarContext'
import type { DateEnv } from '../datelib/env'

export interface DropInfo extends DatePointApi {
  draggedEl: HTMLElement
  jsEvent: MouseEvent
  view: ViewApi
}

export type EventReceiveInfo = EventReceiveLeaveData
export type EventLeaveInfo = EventReceiveLeaveData
export interface EventReceiveLeaveData { // will this become public?
  draggedEl: HTMLElement
  event: EventApi
  relatedEvents: EventApi[]
  revert: () => void
  view: ViewApi
}

export function buildDatePointApiWithContext(dateSpan: DateSpan, context: CalendarContext) {
  let props = {} as DatePointApi

  for (let transform of context.pluginHooks.datePointTransforms) {
    Object.assign(props, transform(dateSpan, context))
  }

  Object.assign(props, buildDatePointApi(dateSpan, context.dateEnv))

  return props
}

export function buildDatePointApi(span: DateSpan, dateEnv: DateEnv): DatePointApi {
  const { start, startStr } = buildRangeApi(span, dateEnv, span.allDay)

  return {
    date: start,
    dateStr: startStr,
    allDay: span.allDay,
  }
}
