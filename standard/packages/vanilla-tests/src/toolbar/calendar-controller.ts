import { describe, expect, it, vi } from 'vitest'
import { Calendar, CalendarController, CalendarOptions } from 'fullcalendar'
import dayGridPlugin from 'fullcalendar/daygrid'
import { initCalendar } from '../lib/calendar'

/*
A CalendarController follows the calendar it's given to: bound while that calendar is alive, and
unbound when it's destroyed or the controller is replaced or removed.
*/
describe('CalendarController', () => {
  const options: CalendarOptions = {
    initialView: 'dayGridMonth',
    initialDate: '2024-01-15',
  }

  it('is bound to the calendar while rendered', () => {
    const handleDateChange = vi.fn()
    const controller = new CalendarController(handleDateChange)
    const calendar = initCalendar({ ...options, controller })

    expect(controller.view!.type).toBe('dayGridMonth')
    expect(controller.getButtonState().next.isDisabled).toBe(false)

    handleDateChange.mockClear()
    calendar.next()
    expect(handleDateChange).toHaveBeenCalled()
  })

  it('works without a date-change handler', () => {
    const controller = new CalendarController()
    const calendar = initCalendar({ ...options, controller })

    calendar.next()
    expect(controller.getDate()!.toISOString()).toBe('2024-02-01T00:00:00.000Z')
  })

  it('is unbound when the calendar is destroyed', () => {
    const controller = new CalendarController(() => {})
    const calendar = initCalendar({ ...options, controller })

    calendar.destroy()

    expect(controller.view).toBeUndefined()
    expect(controller.getDate()).toBeUndefined()
    expect(controller.getButtonState().next.text).toBe('')
  })

  it('is unbound when the calendar is destroyed before rendering', () => {
    const controller = new CalendarController(() => {})
    const calendar = new Calendar(document.createElement('div'), {
      ...options,
      plugins: [dayGridPlugin],
      timeZone: 'UTC',
      controller,
    })

    expect(controller.view!.type).toBe('dayGridMonth') // usable before render

    calendar.destroy()
    expect(controller.view).toBeUndefined()
  })

  it('unbinds the previous controller when replaced', () => {
    const controllerA = new CalendarController(() => {})
    const controllerB = new CalendarController(() => {})
    const calendar = initCalendar({ ...options, controller: controllerA })

    calendar.setOption('controller', controllerB)

    expect(controllerA.view).toBeUndefined()
    expect(controllerB.view!.type).toBe('dayGridMonth')
  })

  it('unbinds controllers replaced without rendering in between', () => {
    const controllerA = new CalendarController(() => {})
    const controllerB = new CalendarController(() => {})
    const controllerC = new CalendarController(() => {})
    const calendar = initCalendar({ ...options, controller: controllerA })

    calendar.batchRendering(() => {
      calendar.setOption('controller', controllerB)
      calendar.setOption('controller', controllerC)
    })

    expect(controllerA.view).toBeUndefined()
    expect(controllerB.view).toBeUndefined()
    expect(controllerC.view!.type).toBe('dayGridMonth')
  })

  it('unbinds the controller when the option is removed', () => {
    const controller = new CalendarController(() => {})
    const calendar = initCalendar({ ...options, controller })

    calendar.setOption('controller', undefined)

    expect(controller.view).toBeUndefined()
  })

  it('keeps a controller swapped in by the initial datesSet', () => {
    const controllerA = new CalendarController(() => {})
    const controllerB = new CalendarController(() => {})
    const calendar = initCalendar({
      ...options,
      controller: controllerA,
      datesSet(this: Calendar) {
        if (this.getOption('controller') === controllerA) {
          this.setOption('controller', controllerB)
        }
      },
    })

    expect(controllerA.view).toBeUndefined()
    expect(controllerB.view!.type).toBe('dayGridMonth')

    calendar.destroy()
    expect(controllerB.view).toBeUndefined()
  })

  it('is not taken back by a destroyed calendar that renders again', () => {
    const controller = new CalendarController(() => {})
    const calendarX = initCalendar({ ...options, controller })

    calendarX.destroy()
    initCalendar({ ...options, controller, initialView: 'timeGridWeek' })
    calendarX.render()

    expect(controller.view!.type).toBe('timeGridWeek')
  })

  it('can be bound to a new calendar after the old one is destroyed', () => {
    const controller = new CalendarController(() => {})

    initCalendar({ ...options, controller }).destroy()
    initCalendar({ ...options, controller, initialView: 'timeGridWeek' })

    expect(controller.view!.type).toBe('timeGridWeek')
  })
})
