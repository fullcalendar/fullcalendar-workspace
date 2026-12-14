import type { DateRange } from '../datelib/date-range'
import type { DateValueRange, ZonedRange } from '../datelib/date-value'
import type { EventDef } from './event-def'

export interface EventInstance {
  instanceId: string
  defId: string
  range: DateRange | ZonedRange // whole days if the def is all-day, otherwise moments. see getEventDates
}

export type EventInstanceHash = { [instanceId: string]: EventInstance }

// an event's dates with their kind, which is its `allDay`
export function getEventDates(def: EventDef, instance: EventInstance): DateValueRange {
  return { kind: def.allDay ? 'plain' : 'zoned', range: instance.range } as DateValueRange
}
