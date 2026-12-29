import { useMemo } from 'react'
import {
  DateMeta, DateProfile, DayRange, PlainMs, ZonedMs, getDateMeta, useDateEnv,
} from '@fullcalendar/preact/protected-api'

export interface SlotMetaProps {
  dateProfile: DateProfile
  todayRange: DayRange
  nowDate: PlainMs
  nowMs: ZonedMs
}

/*
For the render hooks of a slot and its header. On a timed axis (with `start`), its date and whether it's past are
from its moment, since a repeated hour has two slots with the same `date`
*/
export function useSlotMeta(
  date: PlainMs,
  start: ZonedMs | undefined,
  activeDate: PlainMs | null | undefined,
  { dateProfile, todayRange, nowDate, nowMs }: SlotMetaProps,
): DateMeta {
  const dateEnv = useDateEnv()

  return useMemo(() => {
    const dateMeta = getDateMeta(date, dateEnv, dateProfile, todayRange)
    if (activeDate !== undefined) {
      dateMeta.isDisabled = activeDate === null
    }
    const nowDiff = start == null ? date - nowDate : start - nowMs

    return {
      ...dateMeta,
      date: start == null ? dateMeta.date : new Date(start),
      isPast: !dateMeta.isDisabled && nowDiff < 0,
      isFuture: !dateMeta.isDisabled && nowDiff > 0,
    }
  }, [date, start, activeDate, dateEnv, dateProfile, todayRange, nowDate, nowMs])
}
