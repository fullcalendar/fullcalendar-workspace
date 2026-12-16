// @vitest-environment node
/// <reference types="vitest/globals" />
import React from 'react'
import { renderToString } from 'react-dom/server'

/*
Rendering on a real server, which has no `window` (smoke.tsx runs in jsdom, which has one). React <= 18
warns on every useLayoutEffect call there, so components use useIsomorphicLayoutEffect instead.
Only works on build dist code!
*/
import FullCalendar from '../../react/dist/index.js'
import dayGridPlugin from '../../react/dist/daygrid.js'
import timeGridPlugin from '../../react/dist/timegrid.js'
import listPlugin from '../../react/dist/list.js'
import multiMonthPlugin from '../../react/dist/multimonth.js'

it.each([
  'dayGridMonth',
  'timeGridWeek',
  'listWeek',
  'multiMonthYear',
])('renders %s on the server without errors', (initialView) => {
  expect(typeof window).toBe('undefined')

  let errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})

  try {
    let html = renderToString(
      <FullCalendar
        plugins={[dayGridPlugin, timeGridPlugin, listPlugin, multiMonthPlugin]}
        initialView={initialView}
        initialDate="2024-01-10"
        now="2024-01-10T10:00:00"
        nowIndicator
        headerToolbar={{ start: 'prev,next', center: 'title', end: 'dayGridMonth,timeGridWeek' }}
        eventContent={(info) => <b>{info.event.title}</b>}
        events={[
          { title: 'timed', start: '2024-01-10T09:00:00' },
          { title: 'all-day', start: '2024-01-10' },
        ]}
      />,
    )

    expect(html).toContain('timed')
    expect(html).toContain('all-day')
    expect(errorSpy.mock.calls.map((args) => String(args[0]))).toEqual([])
  } finally {
    errorSpy.mockRestore()
  }
})
