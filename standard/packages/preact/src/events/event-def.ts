import { RecurringDef } from './recurring-event'
import { EventUi } from './event-ui'
import { EventRefined } from './event-parse'
import { Dictionary } from '../util/object'

export interface EventDef { // TODO: add recurring type here?
  defId: string
  sourceId: string
  publicId: string
  groupId: string
  allDay: boolean
  hasEnd: boolean
  recurringDef: RecurringDef | null
  title: string
  url: string
  ui: EventUi
  interactive?: boolean
  extendedProps: Dictionary

  // what it was given, if its dates were read in `eventTimeZone`, to read them again when that changes. Not for
  // a single event that was moved since
  zonelessInput: EventRefined | null
}

export type EventDefHash = { [defId: string]: EventDef }
