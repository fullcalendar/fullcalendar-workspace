import { Duration } from '@fullcalendar/preact/public-api'
import { DateEnv, DateRange, PlainMs, ZonedRange } from '@fullcalendar/preact/protected-api'

/*
The slots of a timed timeline, as moments. Each window (the visible hours of one day) has its own grid of
wall-clock times, so every day keeps to the same times on either side of a clock change.

A slot ends where the next one starts, or where its window does. So a clock change can make one shorter or
longer than `slotDuration`. It's drawn as wide as the others, and dates are placed by their share of its real
length (see slot-coverage.ts)
*/
export function buildTimeAxis(
  windows: DateRange[],
  slotDuration: Duration,
  dateEnv: DateEnv,
  isDateVisible: (date: PlainMs) => boolean,
): ZonedRange[] {
  const { zone } = dateEnv
  const slots: ZonedRange[] = []

  for (const window of windows) {
    const windowStart = zone.toZoned(window.start)
    const windowEnd = zone.toZoned(window.end)

    if (zone.toPlain(windowStart) >= window.end) { // a clock change skips the window
      continue
    }

    // if a clock change skips its first time, it still starts with a slot
    const starts = [windowStart]

    for (let date = window.start; date < window.end; date = dateEnv.add(date, slotDuration)) {
      for (const start of zone.occurrences(date)) {
        if (start > windowStart && start < windowEnd) {
          starts.push(start)
        }
      }
    }

    starts.sort((a, b) => a - b)
    starts.forEach((start, i) => {
      if (isDateVisible(zone.toPlain(start))) {
        slots.push({ start, end: starts[i + 1] ?? windowEnd })
      }
    })
  }

  return slots
}
