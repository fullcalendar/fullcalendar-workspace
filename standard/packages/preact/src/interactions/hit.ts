import { DateValue, toPlainMs, toZonedMs } from '../datelib/date-value'
import { DateProfile } from '../date-profile/DateProfileGenerator'
import { DateSpan } from '../events/date-span'
import type { DateDelta } from '../events/event-mutation'
import { diffDates } from '../util/date'
import { Rect } from '../util/geom'
import { ViewContext } from '../context/ViewContext'

export interface Hit {
  componentId?: string // set by HitDragging, from its target
  context?: ViewContext // set by HitDragging, from its target
  layer?: number // set by HitDragging, from its target
  dateProfile: DateProfile
  dateSpan: DateSpan
  getDayEl: () => HTMLElement
  rect: Rect // relative to the target's element, until HitDragging makes it the page's
  largeUnit?: string // TODO: have timeline set this!
}

/*
How far it is from one hit to another, or between other dates in their place: in real time if either is a
moment, otherwise on the clock. Always on the clock for an event that stays all-day, where a day isn't
always 24 hours
*/
export function computeHitDelta(
  hit0: Hit,
  hit1: Hit,
  largeUnit: string | null | undefined,
  staysAllDay: boolean,
  date0 = getHitStart(hit0),
): DateDelta {
  const { zone } = hit0.context.dateEnv
  const { dateEnv } = hit1.context
  const date1 = getHitStart(hit1)

  return !staysAllDay && (date0.kind === 'zoned' || date1.kind === 'zoned')
    ? { kind: 'elapsed', ms: toZonedMs(date1, dateEnv.zone) - toZonedMs(date0, zone) }
    : { kind: 'civil', duration: diffDates(toPlainMs(date0, zone), toPlainMs(date1, dateEnv.zone), dateEnv, largeUnit) }
}

export function getHitStart({ dateSpan }: Hit): DateValue {
  return { kind: dateSpan.kind, ms: dateSpan.range.start } as DateValue
}
