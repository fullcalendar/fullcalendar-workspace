import { expect, it, vi } from 'vitest'
import { strictModeFactor } from 'fullcalendar/protected-api'
import adaptivePlugin from 'fullcalendar-scheduler/adaptive'
import { initCalendar } from '@fullcalendar-tests/standard/src/lib/calendar'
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
