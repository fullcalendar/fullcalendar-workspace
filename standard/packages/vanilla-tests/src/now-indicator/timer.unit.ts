import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createNowManager } from '../../../preact/src/now/CalendarNowManager'
import { createNowTimerRunner } from '../../../preact/src/now/NowTimerRunner'
import { DateEnv } from '../../../preact/src/datelib/env'
import { buildWeekRules } from '../../../preact/src/datelib/week-rules'
import { DateFormatting } from '../../../preact/src/datelib/date-formatting'

// When the timer behind "now" and "today" wakes around clock changes
describe('now timer', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.stubGlobal('document', { addEventListener() {}, removeEventListener() {} })
  })
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  // the instants it changed at, and what the clock read then
  function recordChanges(timeZone: string, unit: string, start: string, hours: number): string[] {
    vi.setSystemTime(start)
    const week = { dow: 0, doy: 4 }
    const dateEnv = new DateEnv(
      new DateFormatting({
        timeZone,
        calendarSystem: 'gregory',
        locale: { codeArg: 'en', codes: ['en'], week, simpleNumberFormat: new Intl.NumberFormat('en'), options: {} },
      }),
      buildWeekRules(week),
    )
    const nowManager = createNowManager()
    nowManager.handleInput(dateEnv, undefined as any)

    const getOutput = () => runner.update({ unit, unitValue: 1, nowIndicatorSnap: true, nowManager, dateEnv })
    const changes: string[] = []
    const runner = createNowTimerRunner(() => {
      const { nowDate, nowMs } = getOutput()
      changes.push(
        `${new Date().toISOString().slice(11, 16)}Z ${new Date(nowDate).toISOString().slice(0, 16)} ` +
        `${new Date(nowMs).toISOString().slice(11, 16)}Z`,
      )
    })
    getOutput()
    runner.start()
    vi.advanceTimersByTime(hours * 3600000)
    runner.stop()
    return changes
  }

  it('wakes at each hour, and at the clock change that repeats one', () => {
    // 1:30 EDT. the clock goes back from 2:00 to 1:00 at 6:00Z
    expect(recordChanges('America/New_York', 'hour', '2026-11-01T05:30Z', 2)).toEqual([
      '06:00Z 2026-11-01T01:00 06:00Z',
      '07:00Z 2026-11-01T02:00 07:00Z',
    ])
  })

  it('wakes at the clock change that skips an hour', () => {
    expect(recordChanges('America/New_York', 'hour', '2026-03-08T06:30Z', 2)).toEqual([
      '07:00Z 2026-03-08T03:00 07:00Z',
      '08:00Z 2026-03-08T04:00 08:00Z',
    ])
  })

  it('wakes at a half-hour clock change', () => {
    // 1:45 at +11:00. the clock goes back from 2:00 to 1:30 at 15:00Z, so 1:00 was only at 14:00Z
    expect(recordChanges('Australia/Lord_Howe', 'hour', '2026-04-04T14:45Z', 1)).toEqual([
      '15:00Z 2026-04-05T01:00 14:00Z',
      '15:30Z 2026-04-05T02:00 15:30Z',
    ])
  })

  it('wakes at midnight, and again when the clock goes back to it', () => {
    // 23:30 in Havana. midnight is at 4:00Z, and again at 5:00Z
    expect(recordChanges('America/Havana', 'day', '2026-11-01T03:30Z', 2)).toEqual([
      '04:00Z 2026-11-01T00:00 04:00Z',
      '05:00Z 2026-11-01T00:00 05:00Z',
    ])
  })
})
