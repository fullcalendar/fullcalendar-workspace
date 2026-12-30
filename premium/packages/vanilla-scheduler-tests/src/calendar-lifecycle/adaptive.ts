import { expect, it, vi } from 'vitest'
import { strictModeFactor } from 'fullcalendar/protected-api'
import adaptivePlugin from 'fullcalendar-scheduler/adaptive'
import { Calendar } from 'fullcalendar'
import dayGridPlugin from 'fullcalendar/daygrid'
import classicThemePlugin from 'fullcalendar/themes/classic'
import { createCalendarElement, initCalendar } from '@fullcalendar-tests/standard/src/lib/calendar'
import { waitForSettle } from '@fullcalendar-tests/standard/src/lib/settle'

it('removes each adaptive print listener once across repeated mounts of one calendar', async () => {
  const add = vi.spyOn(window, 'addEventListener')
  const remove = vi.spyOn(window, 'removeEventListener')
  try {
    const calendar = initCalendar({ plugins: [adaptivePlugin] })
    const { emitter } = calendar.getCurrentData()
    for (let i = 0; i < 5; i++) {
      if (i) {
        calendar.render()
      }
      await waitForSettle()
      calendar.destroy()
      expect(emitter.hasHandlers('_unmount')).toBe(false)
    }

    for (const type of ['beforeprint', 'afterprint']) {
      const added = add.mock.calls.filter(([name]) => name === type)
      expect(added).toHaveLength(5 * strictModeFactor)
      expect(remove.mock.calls.filter(([name]) => name === type)).toEqual(added)
    }
  } finally {
    add.mockRestore()
    remove.mockRestore()
  }
})

it('keeps the shared print listeners until the last calendar unmounts', async () => {
  const options = { plugins: [adaptivePlugin] }
  const first = initCalendar(options)
  const second = initCalendar(options)
  await waitForSettle()

  const remove = vi.spyOn(window, 'removeEventListener')
  try {
    const removedPrintListeners = () => remove.mock.calls
      .map(([name]) => name)
      .filter((name) => name === 'beforeprint' || name === 'afterprint')

    first.destroy()
    expect(removedPrintListeners()).toEqual([])
    second.destroy()
    expect(removedPrintListeners().sort()).toEqual(['afterprint', 'beforeprint'])
  } finally {
    remove.mockRestore()
  }
})

it('selects the print renderer per calendar, without the test plugin', async () => {
  const plugins = [dayGridPlugin, classicThemePlugin]
  const options = { initialView: 'dayGridMonth', tableClass: 'check-table' }
  const first = new Calendar(createCalendarElement(), { ...options, plugins: [...plugins, adaptivePlugin] })
  const second = new Calendar(createCalendarElement(), { ...options, plugins })
  first.render()
  second.render()
  await waitForSettle()
  const screen = second.el.querySelector('.check-table')
  expect(screen?.tagName).toBe('DIV')
  first.trigger('_beforeprint')
  second.trigger('_beforeprint')
  expect(first.el.querySelector('.check-table')?.tagName).toBe('TABLE')
  expect(second.el.querySelector('.check-table')).toBe(screen)
  first.trigger('_afterprint')
  second.trigger('_afterprint')
  await waitForSettle()
  expect(first.el.querySelector('.check-table')?.tagName).toBe('DIV')
  expect(second.el.querySelector('.check-table')).toBe(screen)
})
