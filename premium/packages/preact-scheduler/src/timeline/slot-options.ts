import { BaseOptionsRefined } from '@fullcalendar/core/protected-api'
import { Duration } from '@fullcalendar/preact/public-api'
import {
  config, createDuration, DateEnv, DateRange, greatestDurationDenominator, isInt, warn, wholeDivideDurations,
} from '@fullcalendar/preact/protected-api'

export interface SlotOptions {
  labelInterval: Duration
  slotDuration: Duration
  slotPrecision: BaseOptionsRefined['slotPrecision']
  roundIndicator: boolean
  slotsPerLabel: number
  isTimeScale: boolean
  largeUnit: string
  snapDuration: Duration
  snapsPerSlot: number
}

const MIN_AUTO_LABELS = 18 // more than `12` months but less that `24` hours
export const MAX_AUTO_SLOTS_PER_LABEL = 6 // allows 6 10-min slots in an hour
const MAX_AUTO_CELLS = 200 // allows 4-days to have a :30 slot duration
config.MAX_TIMELINE_SLOTS = 1000

// potential nice values for slot-duration and interval-duration
const STOCK_SUB_DURATIONS = [ // from largest to smallest
  { years: 1 },
  { months: 1 },
  { days: 1 },
  { hours: 1 },
  { minutes: 30 },
  { minutes: 15 },
  { minutes: 10 },
  { minutes: 5 },
  { minutes: 1 },
  { seconds: 30 },
  { seconds: 15 },
  { seconds: 10 },
  { seconds: 5 },
  { seconds: 1 },
  { milliseconds: 500 },
  { milliseconds: 100 },
  { milliseconds: 10 },
  { milliseconds: 1 },
]

// Resolve both intervals before deciding which units may subdivide a slot for interaction.
export function resolveSlotOptions(currentRange: DateRange, dateEnv: DateEnv, options: BaseOptionsRefined): SlotOptions {
  let { slotHeaderInterval: labelInterval, slotDuration, slotPrecision } = options
  const { start, end } = currentRange

  if (labelInterval && dateEnv.countDurationsBetween(start, end, labelInterval) > config.MAX_TIMELINE_SLOTS) {
    warn('Invalid option `slotHeaderInterval`: too many timeline cells.')
    labelInterval = null
  }
  if (slotDuration && dateEnv.countDurationsBetween(start, end, slotDuration) > config.MAX_TIMELINE_SLOTS) {
    warn('Invalid option `slotDuration`: too many timeline cells.')
    slotDuration = null
  }
  if (labelInterval && slotDuration) {
    const count = wholeDivideDurations(labelInterval, slotDuration)
    if (count === null || count < 1) {
      warn('Invalid option `slotHeaderInterval`: must be a multiple of `slotDuration`.')
      slotDuration = null
    }
  }

  labelInterval ||= chooseLabelInterval(slotDuration, currentRange, dateEnv)
  slotDuration ||= chooseSlotDuration(labelInterval, currentRange, dateEnv)
  const isTimeScale = Boolean(slotDuration.milliseconds)
  const unit = !isTimeScale && greatestDurationDenominator(slotDuration).unit
  const largeUnit = unit && /year|month|week/.test(unit) ? unit : null
  let snapDuration = options.snapDuration && createDuration(options.snapDuration)
  let snapsPerSlot = snapDuration && wholeDivideDurations(slotDuration, snapDuration)
  if (!snapsPerSlot || (!isTimeScale && !isInt(snapDuration.days))) {
    snapDuration = slotDuration
    snapsPerSlot = 1
  }

  return {
    labelInterval, slotDuration, slotPrecision, isTimeScale, largeUnit, snapDuration, snapsPerSlot,
    slotsPerLabel: wholeDivideDurations(labelInterval, slotDuration),
    roundIndicator: slotPrecision === 'slot' && options.nowIndicatorSnap === 'auto',
  }
}

// Prefer the largest stock interval that fits enough labels or groups a manageable number of slots.
function chooseLabelInterval(slot: Duration | undefined, range: DateRange, dateEnv: DateEnv): Duration {
  let interval: Duration
  for (const input of STOCK_SUB_DURATIONS) {
    interval = createDuration(input)
    if (slot) {
      const count = wholeDivideDurations(interval, slot)
      if (count !== null && count <= MAX_AUTO_SLOTS_PER_LABEL) {
        return interval
      }
    } else if (dateEnv.countDurationsBetween(range.start, range.end, interval) >= MIN_AUTO_LABELS) {
      return interval
    }
  }
  return slot || interval
}

function chooseSlotDuration(label: Duration, range: DateRange, dateEnv: DateEnv): Duration {
  for (const input of STOCK_SUB_DURATIONS) {
    const slot = createDuration(input)
    const count = wholeDivideDurations(label, slot)
    if (count !== null && count > 1 && count <= MAX_AUTO_SLOTS_PER_LABEL) {
      return dateEnv.countDurationsBetween(range.start, range.end, slot) > MAX_AUTO_CELLS ? label : slot
    }
  }
  return label
}
