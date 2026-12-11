import { describe, expect, it } from 'vitest'
import { CalendarOptions } from 'fullcalendar'
import { createElement } from 'fullcalendar/preact'
import { useHitTarget, wallClockMs, toMarkerDateProfile } from 'fullcalendar/protected-api'
import { initCalendar } from '../lib/calendar'
import { getRectCenter, pointer } from '../lib/pointer'
import { waitForSettle } from '../lib/settle'

/*
useHitTarget, through a custom view: a date click reaches the view's latest queryHit, on its latest element
*/
describe('useHitTarget', () => {
  const elRef: { current: HTMLElement | null } = { current: null }

  // one day-wide hit, for the current date range. the root element's tag alternates by week
  function HitView(props: { dateProfile: any }) {
    const { dateProfile } = props

    useHitTarget(elRef, {
      queryHit(_isRtl, _positionLeft, _positionTop, elWidth, elHeight) {
        return {
          dateProfile,
          dateSpan: { range: dateProfile.currentRange, allDay: true },
          getDayEl: () => elRef.current,
          rect: { left: 0, right: elWidth, top: 0, bottom: elHeight },
          layer: 0,
        }
      },
    } as any)

    const weekIndex = Math.floor(wallClockMs(dateProfile.currentRange.start) / (7 * 24 * 60 * 60 * 1000))

    return createElement(weekIndex % 2 ? 'section' : 'div', {
      ref: elRef,
      style: { height: '100px' },
    })
  }

  const options: CalendarOptions = {
    plugins: [{
      name: 'hit-view',
      views: {
        hitView: {
          duration: { days: 1 },
          content: (info: any) => createElement(HitView, { dateProfile: toMarkerDateProfile(info.dateProfile) }),
        },
      },
    }],
    initialView: 'hitView',
    initialDate: '2024-01-04', // a Thursday. weeks since the epoch start on Thursdays
  }

  async function clickView(): Promise<void> {
    await pointer.click(getRectCenter(elRef.current!.getBoundingClientRect()))
    await waitForSettle()
  }

  it('reports a date click with the latest queryHit', async () => {
    const clickedDates: string[] = []
    const calendar = initCalendar({
      ...options,
      dateClick(info) {
        clickedDates.push(info.dateStr)
      },
    })
    await waitForSettle()
    const firstEl = elRef.current

    calendar.next() // same week, same element
    await waitForSettle()
    expect(elRef.current).toBe(firstEl)
    await clickView()

    expect(clickedDates).toEqual(['2024-01-05'])
  })

  it('follows the element when it changes', async () => {
    const clickedDates: string[] = []
    const calendar = initCalendar({
      ...options,
      dateClick(info) {
        clickedDates.push(info.dateStr)
      },
    })
    await waitForSettle()
    const firstEl = elRef.current

    calendar.gotoDate('2024-01-11') // another week, so the root element's tag changes
    await waitForSettle()
    expect(elRef.current).not.toBe(firstEl)
    await clickView()

    expect(clickedDates).toEqual(['2024-01-11'])
  })
})
