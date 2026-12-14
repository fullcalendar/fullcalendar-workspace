import { DateRange, rangesEqual } from '../datelib/date-range'
import { DateValue, DateValueRange, joinDates, toPlainMs, toPlainRange, toZonedRange } from '../datelib/date-value'
import { DateInput, DateEnv } from '../datelib/env'
import { Duration } from '../datelib/duration'
import { parseEventDef, refineEventDef } from './event-parse'
import { EventInstance } from './event-instance'
import { EventRenderRange, compileEventUi, getEventRangeMoments } from '../event-segs/event-ranges'
import { EventUiBases } from './event-ui'
import { CalendarContext } from '../context/CalendarContext'
import { guid } from '../util/misc'
import { refineProps, identity, Identity } from '../options/refine'

/*
A data-structure for a date-range that will be visually displayed.
Contains other metadata like allDay, and anything else Components might like to store.

TODO: in future, put otherProps in own object.
*/

export interface DateSpanInput {
  start: DateInput
  end: DateInput
  allDay?: boolean
  [otherProp: string]: any
}

/*
Its dates are moments on an axis of moments (the timeline's), and readings on an axis of clock times or
days, where two places may be the same moment
*/
export type DateSpan = DateValueRange & {
  allDay: boolean // always readings
  [otherProp: string]: any
}

export interface RangeApi {
  start: Date
  end: Date
  startStr: string
  endStr: string
}

export interface DateSpanApi extends RangeApi {
  allDay: boolean
}

export interface RangeApiWithTimeZone extends RangeApi {
  timeZone: string
}

export interface DatePointApi {
  date: Date
  dateStr: string
  allDay: boolean
}

const STANDARD_PROPS = {
  start: identity as Identity<DateInput>,
  end: identity as Identity<DateInput>,
  allDay: Boolean,
}

// null if there's no start, or if the dates are moments and not in order
export function parseDateSpan(raw: DateSpanInput, dateEnv: DateEnv, defaultDuration: Duration): DateSpan | null {
  let { refined, extra } = refineProps(raw, STANDARD_PROPS)
  let startInput = refined.start != null ? dateEnv.createMarkerMeta(refined.start) : null
  let endInput = refined.end != null ? dateEnv.createMarkerMeta(refined.end) : null

  if (!startInput) {
    return null
  }

  let allDay = refined.allDay ?? (startInput.isTimeUnspecified && (!endInput || endInput.isTimeUnspecified))
  let { zone } = dateEnv
  let start: DateValue = startInput
  let end: DateValue | null = endInput

  if (allDay) {
    start = { kind: 'plain', ms: toPlainMs(start, zone) }
    end = end && { kind: 'plain', ms: toPlainMs(end, zone) }
  }

  if (!end) {
    end = start.kind === 'zoned'
      ? { kind: 'zoned', ms: dateEnv.addZoned(start.ms, defaultDuration) }
      : { kind: 'plain', ms: dateEnv.add(start.ms, defaultDuration) }
  }

  let dates: DateValueRange | null = start.kind === 'plain' && end.kind === 'plain'
    ? { kind: 'plain', range: { start: start.ms, end: end.ms } }
    : joinDates(start, end, zone)

  return dates && { ...extra, ...dates, allDay }
}

export function isDateSpansEqual(span0: DateSpan, span1: DateSpan): boolean {
  return rangesEqual<number>(span0.range, span1.range) &&
    span0.allDay === span1.allDay &&
    isSpanPropsEqual(span0, span1)
}

// the NON-DATE-RELATED props
function isSpanPropsEqual(span0: DateSpan, span1: DateSpan): boolean {
  for (let propName in span1) {
    if (propName !== 'range' && propName !== 'allDay') {
      if (span0[propName] !== span1[propName]) {
        return false
      }
    }
  }

  // are there any props that span0 has that span1 DOESN'T have?
  // both have range/allDay, so no need to special-case.
  for (let propName in span0) {
    if (!(propName in span1)) {
      return false
    }
  }

  return true
}

export function buildDateSpanApi(span: DateSpan, dateEnv: DateEnv): DateSpanApi {
  return {
    ...buildRangeApi(span, dateEnv, span.allDay),
    allDay: span.allDay,
  }
}

export function buildRangeApiWithTimeZone(range: DateRange, dateEnv: DateEnv, omitTime?: boolean): RangeApiWithTimeZone {
  return {
    ...buildRangeApi({ kind: 'plain', range }, dateEnv, omitTime),
    timeZone: dateEnv.timeZone,
  }
}

export function buildRangeApi(dates: DateValueRange, dateEnv: DateEnv, omitTime?: boolean): RangeApi {
  let { start, end } = toZonedRange(dates, dateEnv.zone)
  let plainRange = omitTime && toPlainRange(dates, dateEnv.zone)

  return {
    start: new Date(start),
    end: new Date(end),
    startStr: plainRange ? dateEnv.formatIso(plainRange.start, { omitTime }) : dateEnv.formatZonedIso(start),
    endStr: plainRange ? dateEnv.formatIso(plainRange.end, { omitTime }) : dateEnv.formatZonedIso(end),
  }
}

// the selection as an event's render range. `dates`: the part of it in the view, of its axis's kind
export function fabricateEventRange(
  dateSpan: DateSpan,
  dates: DateValueRange,
  eventUiBases: EventUiBases,
  context: CalendarContext,
): EventRenderRange {
  let { zone } = context.dateEnv
  let res = refineEventDef({ editable: false }, context)
  let def = parseEventDef(
    res.refined,
    res.extra,
    '', // sourceId
    dateSpan.allDay,
    true, // hasEnd
    context,
  )

  let instance: EventInstance = {
    instanceId: guid(),
    defId: def.defId,
    range: dateSpan.allDay ? toPlainRange(dates, zone) : toZonedRange(dateSpan, zone),
  }
  let eventRange: EventRenderRange = {
    ...dates,
    def,
    ui: compileEventUi(def, eventUiBases),
    instance,
    isStart: true,
    isEnd: true,
  }

  if (!dateSpan.allDay) {
    instance.range = getEventRangeMoments(eventRange, zone) // only the part in the view
  }

  return eventRange
}
