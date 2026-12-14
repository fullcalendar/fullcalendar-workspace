import { EventStore, getEventStoreDates, filterEventStoreDefs } from '../events/event-store'
import { expandRecurring, expandRecurringDef } from '../events/recurring-event'
import { DateRange } from '../datelib/date-range'
import { DateValueRange, OpenDateValueRange, dateValueRangeContains, toPlainRange } from '../datelib/date-value'
import { EventInput, ParsedEvent, parseEventDates } from '../events/event-parse'
import { DateSpanApi } from '../events/date-span'
import { EventImpl } from '../api/EventImpl'
import { SplittableProps } from '../event-segs/slicing'
import { CalendarContext } from '../context/CalendarContext'

// TODO: rename to "criteria" ?
export type ConstraintInput = 'businessHours' | string | EventInput | EventInput[]
export type Constraint = 'businessHours' | string | ParsedEvent[] | false // false means won't pass at all
export type OverlapFunc = ((stillEvent: EventImpl, movingEvent: EventImpl | null) => boolean)
export type AllowFunc = (span: DateSpanApi, movingEvent: EventImpl | null) => boolean
export type IsPropsValidTester = (props: SplittableProps, context: CalendarContext) => boolean

export function normalizeConstraint(input: ConstraintInput, context: CalendarContext): Constraint | null {
  if (typeof input === 'object' && input) { // non-null object
    return (Array.isArray(input) ? input : [input])
      .map((eventInput) => parseEventDates(eventInput, null, context, true)) // allowOpenRange=true
      .filter(Boolean)
  } if (input != null) {
    return String(input)
  }
  return null
}

// whether the dates satisfy every constraint: each must have a range containing them
export function allConstraintsPass(
  constraints: Constraint[],
  subjectDates: DateValueRange,
  otherEventStore: EventStore,
  businessHoursUnexpanded: EventStore,
  context: CalendarContext,
): boolean {
  let { zone } = context.dateEnv

  return constraints.every((constraint) => (
    getConstraintDates(constraint, toPlainRange(subjectDates, zone), otherEventStore, businessHoursUnexpanded, context)
      .some((dates) => dateValueRangeContains(dates, subjectDates, zone))
  ))
}

function getConstraintDates(
  constraint: Constraint,
  subjectRange: DateRange, // for expanding a recurring constraint, or expanding business hours
  otherEventStore: EventStore, // for if constraint is an even group ID
  businessHoursUnexpanded: EventStore, // for if constraint is 'businessHours'
  context: CalendarContext, // for expanding businesshours
): OpenDateValueRange[] {
  if (constraint === 'businessHours') {
    return getEventStoreDates(
      expandRecurring(businessHoursUnexpanded, subjectRange, context),
    )
  }

  if (typeof constraint === 'string') { // an group ID
    return getEventStoreDates(
      filterEventStoreDefs(otherEventStore, (eventDef) => eventDef.groupId === constraint),
    )
  }

  return (constraint || []).flatMap(({ def, dates }) => ( // if it's false, none
    dates || expandRecurringDef(def, subjectRange, context).map((occurrence) => occurrence.dates)
  ))
}
