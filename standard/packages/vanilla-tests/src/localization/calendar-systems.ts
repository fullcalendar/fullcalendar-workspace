import { expect, it } from 'vitest'
import { chinese, coptic, hebrew, persian, islamicUmmAlQura as islamic } from 'fullcalendar/calendar-systems'
import { initCalendar } from '../lib/calendar'
import { DayGridModel } from '../lib/models/day-grid'
import { queryPart, queryParts } from '../lib/models/events'
import { waitForSettle } from '../lib/settle'

it('switches month boundaries and labels without moving an event or renumbering its week', async () => {
  const calendar = initCalendar({
    initialView: 'dayGridMonth', initialDate: '2024-03-25', weekNumbers: true,
    events: [{ id: 'a', start: '2024-03-25' }],
  })
  await waitForSettle()
  const grid = new DayGridModel(calendar.el)
  function week() {
    const cell = grid.getDayCell('2024-03-25')
    const row = queryParts(calendar.el, 'dayRow').find((el) => el.contains(cell))!
    return queryPart(row, 'inlineWeekNumber')!.textContent
  }
  const originalWeek = week()

  calendar.setOption('calendarSystem', persian)
  await waitForSettle()
  expect(calendar.view.title).toMatch(/Farvardin.*1403/)
  expect(calendar.view.currentStart).toEqual(new Date('2024-03-20'))
  expect(calendar.view.currentEnd).toEqual(new Date('2024-04-20'))
  const cell = grid.getDayCell('2024-03-25')
  expect(queryPart(cell, 'dayCellTopInner')!.textContent).toBe('6')
  expect(cell.contains(grid.getEventEls('a')[0])).toBe(true)
  expect(week()).toBe(originalWeek)

  calendar.setOption('calendarSystem', hebrew)
  await waitForSettle()
  expect(calendar.view.title).toContain('Adar II')
  expect(week()).toBe(originalWeek)

  calendar.setOption('calendarSystem', undefined)
  await waitForSettle()
  expect(calendar.view.title).toBe('March 2024')
  expect(grid.getDayCell('2024-03-25').contains(grid.getEventEls('a')[0])).toBe(true)
})

it('navigates from a 13-month Hebrew year to a 12-month year', async () => {
  const calendar = initCalendar({
    initialView: 'multiMonthYear', initialDate: '2024-03-25', calendarSystem: hebrew,
  })
  await waitForSettle()
  const titles = () => queryParts(calendar.el, 'singleMonthHeaderInner').map((el) => el.textContent!)
  expect(calendar.view.currentStart).toEqual(new Date('2023-09-16'))
  const months = titles()
  expect(months).toHaveLength(13)
  expect(new Set(months).size).toBe(13)
  expect(months.slice(5, 7)).toEqual(['Adar I', 'Adar II'])
  expect(months[12]).toBe('Elul')

  calendar.next()
  await waitForSettle()
  expect(calendar.view.currentStart).toEqual(new Date('2024-10-03'))
  expect(titles()).toHaveLength(12)
  expect(titles().filter((name) => name.includes('Adar'))).toEqual(['Adar'])
})

it('marks lunar month starts in a continuous DayGrid year', async () => {
  const calendar = initCalendar({
    initialView: 'dayGridYear', initialDate: '2024-03-25', calendarSystem: islamic,
  })
  await waitForSettle()
  const grid = new DayGridModel(calendar.el)
  const label = (date: string) => queryPart(grid.getDayCell(date), 'dayCellTopInner')!.textContent
  expect(label('2024-03-11')).toContain('Ramadan')
  expect(label('2024-04-10')).toContain('Shawwal')
  expect(label('2024-04-01')).toBe('22')
})

it('switches between named imports using their canonical IDs as application keys', async () => {
  const systems = new Map([coptic, chinese, islamic].map(system => [system.id, system]))
  expect(systems.get('islamic-umalqura')).toBe(islamic)
  const calendar = initCalendar({
    initialView: 'dayGridMonth', initialDate: '2024-02-15', calendarSystem: systems.get('chinese'),
  })
  await waitForSettle()
  expect(calendar.view.currentStart).toEqual(new Date('2024-02-10'))
  calendar.setOption('calendarSystem', systems.get('coptic'))
  await waitForSettle()
  expect(calendar.view.currentStart).toEqual(new Date('2024-02-09'))
})

it('navigates from the second Chinese month into its leap month', async () => {
  const calendar = initCalendar({
    initialView: 'dayGridMonth', initialDate: '2023-03-01', calendarSystem: chinese,
  })
  await waitForSettle()
  expect(calendar.view.currentStart).toEqual(new Date('2023-02-20'))
  calendar.next()
  await waitForSettle()
  expect(calendar.view.currentStart).toEqual(new Date('2023-03-22'))
  expect(calendar.view.currentEnd).toEqual(new Date('2023-04-20'))
})

it('omits a Coptic month whose five days are all hidden', async () => {
  const calendar = initCalendar({
    initialView: 'multiMonthYear', initialDate: '2021-03-01', calendarSystem: coptic,
    hiddenDays: [1, 2, 3, 4, 5], // September 6–10, 2021 is Monday through Friday
  })
  await waitForSettle()
  const tiles = () => queryParts(calendar.el, 'singleMonthHeaderInner')
  expect(tiles()).toHaveLength(12)

  calendar.setOption('hiddenDays', [])
  await waitForSettle()
  expect(tiles()).toHaveLength(13)
})
