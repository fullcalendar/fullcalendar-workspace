import { beforeEach, describe, expect, it } from 'vitest'
import { Calendar, CalendarOptions } from 'fullcalendar'
import { initCalendar } from '../lib/calendar'
import { ToolbarModel } from '../lib/models/toolbar'
import { waitForSettle } from '../lib/settle'

/*
A button's options from a plugin (a theme, say) and the user's combine like top-level options: classes
join, iconContent falls back to the plugin's when the user's returns `true`, didMount/willUnmount both
run, and the rest is the user's.
*/
describe('per-button options merging', () => {
  let calls: string[]

  const pluginButtons = {
    today: {
      class: () => {
        calls.push('plugin class')
        return 'plugin-class'
      },
      didMount: () => {
        calls.push('plugin didMount')
      },
      willUnmount: () => {
        calls.push('plugin willUnmount')
      },
      text: 'Plugin text',
    },
  }

  const userClass = () => {
    calls.push('user class')
    return 'user-class'
  }
  const userDidMount = () => {
    calls.push('user didMount')
  }
  const userWillUnmount = () => {
    calls.push('user willUnmount')
  }

  function buildUserButtons() { // a new object each time, with the same functions
    return {
      today: { class: userClass, didMount: userDidMount, willUnmount: userWillUnmount, text: 'User text' },
    }
  }

  const options: CalendarOptions = {
    plugins: [{ name: 'button-defaults', optionDefaults: { buttons: pluginButtons } }],
    initialView: 'dayGridMonth',
    headerToolbar: { start: 'today', center: '', end: '' },
  }

  beforeEach(() => {
    calls = []
  })

  function getTodayButtonEl(calendar: Calendar): HTMLElement {
    const buttonEls = ToolbarModel.header(calendar.el)!.getButtons()
    expect(buttonEls.length).toBe(1)
    return buttonEls[0]
  }

  it('joins classes, runs both lifecycle callbacks, and takes the user\'s text', async () => {
    const calendar = initCalendar({ ...options, buttons: buildUserButtons() })
    await waitForSettle()

    const buttonEl = getTodayButtonEl(calendar)
    expect(buttonEl.classList.contains('plugin-class')).toBe(true)
    expect(buttonEl.classList.contains('user-class')).toBe(true)
    expect(buttonEl.textContent).toBe('User text')
    expect(calls.filter((call) => /didMount/.test(call))).toEqual(['plugin didMount', 'user didMount'])

    calls = []
    calendar.setOption('headerToolbar', { start: '', center: '', end: '' })
    await waitForSettle()
    expect(calls).toEqual(['plugin willUnmount', 'user willUnmount'])
  })

  // the user's own layers (initial options, setOption) replace a button's options, as before
  it('replaces the user\'s earlier button options on setOption, keeping the plugin\'s', async () => {
    const calendar = initCalendar({ ...options, buttons: { today: { class: 'user-a' } } })
    await waitForSettle()

    calendar.setOption('buttons', { today: { class: 'user-b' } })
    await waitForSettle()

    const buttonEl = getTodayButtonEl(calendar)
    expect(buttonEl.classList.contains('plugin-class')).toBe(true)
    expect(buttonEl.classList.contains('user-b')).toBe(true)
    expect(buttonEl.classList.contains('user-a')).toBe(false)
  })

  it('treats an equal new buttons object as unchanged', async () => {
    const calendar = initCalendar({ ...options, buttons: buildUserButtons() })
    await waitForSettle()

    calls = []
    calendar.setOption('buttons', buildUserButtons())
    await waitForSettle()
    expect(calls).toEqual([])
  })
})
