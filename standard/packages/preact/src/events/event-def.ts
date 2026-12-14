import { RecurringDef } from './recurring-event'
import { EventUi } from './event-ui'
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

  // of an event given directly, not fetched: its dates as text. empty for others
  datesKey: string
  readIn: string // the time zone its dates were read in
}

export type EventDefHash = { [defId: string]: EventDef }
