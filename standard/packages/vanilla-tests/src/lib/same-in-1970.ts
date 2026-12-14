import { expect } from 'vitest'
import { Calendar, CalendarOptions } from 'fullcalendar'
import { initCalendar } from './calendar'
import { waitForSettle } from './settle'

/*
Dates are numbers, and the first moment of 1970 is 0, so code that tests a date for truthiness goes
wrong there. These render something around 1970-01-01 and again around 1981-01-01 (also a Thursday, in a
year of the same length), and expect the same DOM but for the year.
*/
export async function expectSameIn1970(
  buildOptions: (year: string) => CalendarOptions,
  act?: (calendar: Calendar, year: string) => void | Promise<void>,
): Promise<string> {
  const html1970 = await renderYear('1970', buildOptions, act)
  const html1981 = await renderYear('1981', buildOptions, act)
  expect(html1970).toBe(html1981)
  return html1970
}

async function renderYear(
  year: string,
  buildOptions: (year: string) => CalendarOptions,
  act?: (calendar: Calendar, year: string) => void | Promise<void>,
): Promise<string> {
  const calendar = initCalendar(buildOptions(year))
  await waitForSettle()

  if (act) {
    await act(calendar, year)
    await waitForSettle()
  }

  const html = document.body.innerHTML
  calendar.destroy()
  calendar.el.remove()

  const ids = new Map<string, number>() // ids have counters. number them by first appearance
  return html
    .replace(/\bfc:\w+/g, (id) => 'fc:' + (ids.has(id) ? ids : ids.set(id, ids.size)).get(id))
    .replace(/></g, '>\n<') // for a readable diff
    .replace(new RegExp(year, 'g'), 'YEAR')
    .replace(new RegExp(String(Number(year) - 1), 'g'), 'YEAR-1')
}
