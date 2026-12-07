import { describe, expect, it } from 'vitest'
import { initCalendar } from '../lib/calendar'
import { waitForSettle } from '../lib/settle'
import { getActiveRange } from '../lib/view-dates'

/*
SEE ALSO: navigation/prev-next.ts, for dateAlignment and dateIncrement when navigating
*/
describe('dateAlignment', () => {
  it.each([
    ['a 3-day duration', { duration: { days: 3 } }, ['2017-06-11', '2017-06-14']],
    // the first visible day of the week is Monday
    ['a 5-day count without weekends', { dayCount: 5, weekends: false }, ['2017-06-12', '2017-06-17']],
  ])('of a week aligns %s with the week', async (_desc, extraOptions, expectedRange) => {
    const calendar = initCalendar({
      initialView: 'timeGrid',
      dateAlignment: 'week',
      initialDate: '2017-06-15',
      ...extraOptions,
    })
    await waitForSettle()

    expect(getActiveRange(calendar)).toEqual(expectedRange)
  })

  // a one-day view aligned to the week starts on Sunday, a hidden day: it used to throw. it starts
  // on the week's first visible day instead (the 5-day count's behavior just above)
  it.each(['dayGridDay', 'timeGridDay', 'listDay'])(
    'of a week starts a one-day view on the first visible day of the week, with weekends hidden, and navigates by weeks (%s)',
    async (initialView) => {
      const calendar = initCalendar({
        initialView,
        dateAlignment: 'week',
        weekends: false,
        initialDate: '2017-06-15', // a Thursday
      })
      await waitForSettle()
      expect(getActiveRange(calendar)).toEqual(['2017-06-12', '2017-06-13'])

      calendar.next()
      await waitForSettle()
      expect(getActiveRange(calendar)).toEqual(['2017-06-19', '2017-06-20'])

      calendar.prev()
      calendar.prev()
      await waitForSettle()
      expect(getActiveRange(calendar)).toEqual(['2017-06-05', '2017-06-06'])
    },
  )

  // https://github.com/fullcalendar/fullcalendar/issues/4363
  it('of a year aligns with the start of the year', async () => {
    const calendar = initCalendar({
      initialView: 'dayGrid',
      duration: { months: 1 },
      dateAlignment: 'year',
      initialDate: '2017-06-15',
    })
    await waitForSettle()

    expect(getActiveRange(calendar)).toEqual(['2017-01-01', '2017-02-05'])
  })
})
