import { EventRenderRange, getEventRangeMoments } from '../../event-segs/event-ranges'
import { getEventDates } from '../event-instance'
import { DateValue, toPlainMs, toZonedRange } from '../../datelib/date-value'
import { TimeZone, ZonedMs } from '../../datelib/time-zone'
import { rangeContainsMarker, DayRange } from '../../datelib/date-range'
import { DateFormatter, DateTimeRangeFormatPartWithWeek } from '../../datelib/formatting-interface'
import { MS_PER_DAY, PlainMs, startOfDay } from '../../datelib/marker'
import { joinDateTimeFormatParts } from '../../datelib/formatting-utils'
import { EventImpl, getEventApi } from '../../api/EventImpl'
import { EventApi } from '../../api/EventApi'
import { ViewContext } from '../../context/ViewContext'
import { ViewApi } from '../../api/ViewApi'
import { createAriaKeyboardAttrs } from '../../util/dom-event'
import { Dictionary } from '../../util/object'

/*
What an event component shows and passes to the render hooks: the info objects, the time text, its
tag and attributes, whether it's draggable, and where its range sits relative to today
*/

export interface MinimalEventProps {
  eventRange: EventRenderRange // timed/whole-day span
  slicedStart?: PlainMs // view-sliced timed/whole-day span
  slicedEnd?: PlainMs // view-sliced timed/whole-day span
  // A segment can cover only part of the event.
  isStart: boolean
  isEnd: boolean
  isFirst?: boolean
  isLast?: boolean
  isDragging: boolean // rename to isMirrorDragging? make optional?
  isResizing: boolean // rename to isMirrorResizing? make optional?
  isMirror: boolean
  isSelected: boolean
  isPast: boolean
  isFuture: boolean
  isToday: boolean
  renderProps?: Dictionary // so can include a resource
}

export interface EventTextInfo { // for *TimeClass/*TitleClass handlers
  event: EventApi
  timeText: string
  isNarrow: boolean
  isShort: boolean
}

export interface EventDisplayInfo extends EventTextInfo { // for *Content handlers
  event: EventImpl
  color: string // TODO: add other EventUi props?
  contrastColor: string //
  isDraggable: boolean
  isStartResizable: boolean
  isEndResizable: boolean
  isMirror: boolean
  isStart: boolean
  isEnd: boolean
  isFirst: boolean
  isLast: boolean
  isPast: boolean
  isFuture: boolean
  isToday: boolean
  isSelected: boolean
  isDragging: boolean
  isResizing: boolean
  isInteractive: boolean
  view: ViewApi // specifically for the API

  level: number
  timeClass: string
  titleClass: string

  options: { eventOverlap: boolean }
}

export function computeEventRangeDraggable(eventRange: EventRenderRange, context: ViewContext) {
  let { pluginHooks } = context
  let transformers = pluginHooks.isDraggableTransformers
  let { def, ui } = eventRange
  let val = ui.startEditable

  for (let transformer of transformers) {
    val = transformer(val, def, ui, context)
  }

  return val
}

/*
slicedStart/slicedEnd are optionally supplied to signal where breaks occur in view-specific segment
a better approach is to always slice with dates and always supply this argument,
however, daygrid only slices by row/col
*/
export function buildEventRangeTimeText(
  timeFormat: DateFormatter,
  eventRange: EventRenderRange, // timed/whole-day span
  slicedStart: PlainMs | undefined, // view-sliced timed/whole-day span
  slicedEnd: PlainMs | undefined, // view-sliced timed/whole-day span
  isStart: boolean,
  isEnd: boolean,
  context: ViewContext,
  defaultDisplayEventTime = true,
  defaultDisplayEventEnd = true,
): string {
  const { dateEnv, options } = context
  const { zone } = dateEnv
  const { def, instance } = eventRange
  let { displayEventTime, displayEventEnd } = options

  if (displayEventTime == null) { displayEventTime = defaultDisplayEventTime !== false }
  if (displayEventEnd == null) { displayEventEnd = defaultDisplayEventEnd !== false }

  if (!displayEventTime || def.allDay) {
    return ''
  }

  let { start, end } = toZonedRange(getEventDates(def, instance), zone)

  if (
    !isStart &&
    slicedStart != null &&
    // if seg is the first seg, but start-date cut-off by slotMinTime, (technically isStart=false)
    // we still want to display the original start-time
    startOfDay(slicedStart) !== startOfDay(zone.toPlain(start))
  ) {
    start = zone.toZoned(slicedStart)
  }

  if (
    !isEnd &&
    slicedEnd != null &&
    // See above HACK, but for end-time. A midnight is the end of the day before
    Math.ceil(slicedEnd / MS_PER_DAY) !== Math.ceil(zone.toPlain(end) / MS_PER_DAY)
  ) {
    end = zone.toZoned(slicedEnd)
  }

  if (displayEventEnd && (isStart || isEnd) && def.hasEnd) {
    const rangeParts = dateEnv.formatRangeToParts({ start, end }, timeFormat)
    const multiDaySeparator = detectMultiDayTimes(rangeParts)
    // NOTE: produces strings like '12:00pm - 1:00pm', without condensing dayPeriod,
    // but that's okay since it's technically a different dayPeriod on a different day
    if (multiDaySeparator != null) {
      return joinDateTimeFormatParts(dateEnv.formatZonedToParts(start, timeFormat)) +
        multiDaySeparator +
        joinDateTimeFormatParts(dateEnv.formatZonedToParts(end, timeFormat))
    }

    return joinDateTimeFormatParts(rangeParts)
  }

  return isStart
    ? joinDateTimeFormatParts(dateEnv.formatZonedToParts(start, timeFormat))
    : ''
}

const dateUnits = new Set(['year', 'month', 'day']) // TODO: DRY

function detectMultiDayTimes(parts: DateTimeRangeFormatPartWithWeek[]): string | undefined {
  let sharedPart: DateTimeRangeFormatPartWithWeek | undefined
  let hasDatePart = false

  for (const part of parts) {
    if (part.source === 'shared') {
      sharedPart = part
    } if (dateUnits.has(part.type)) {
      hasDatePart = true
    }
  }

  return hasDatePart ? sharedPart.value : undefined
}

// where an event range is from now. Without `nowMs`, from today
export function getEventRangeMeta(
  eventRange: EventRenderRange,
  todayRange: DayRange,
  zone: TimeZone,
  nowMs?: ZonedMs,
) {
  let { start, end } = getEventRangeMoments(eventRange, zone)
  let startDate = toPlainMs({ kind: eventRange.kind, ms: eventRange.range.start } as DateValue, zone)

  return {
    isPast: end <= (nowMs ?? zone.toZoned(todayRange.start)),
    isFuture: start >= (nowMs ?? zone.toZoned(todayRange.end)),
    isToday: rangeContainsMarker(todayRange, startDate),
  }
}

export function getEventTagAndAttrs(eventRange: EventRenderRange, context: ViewContext): [
  tag: string,
  attrs: any, // TODO
  isInteractive: boolean,
] {
  let { def, instance } = eventRange
  let { url } = def

  if (url) {
    return ['a', { href: url }, true]
  }

  let { emitter, options } = context
  let { eventInteractive } = options

  if (eventInteractive == null) {
    eventInteractive = def.interactive
    if (eventInteractive == null) {
      eventInteractive = Boolean(emitter.hasHandlers('eventClick'))
    }
  }

  let attrs: any

  // mock what happens in EventClicking
  if (eventInteractive) {
    // only attach keyboard-related handlers because click handler is already done in EventClicking
    attrs = createAriaKeyboardAttrs((ev: UIEvent) => {
      emitter.trigger('eventClick', {
        el: ev.target as HTMLElement,
        event: getEventApi(context, def, instance),
        jsEvent: ev as MouseEvent,
        view: context.viewApi,
      })
    })
    attrs = { role: 'button', ...attrs }
  }

  return ['div', attrs, eventInteractive]
}
