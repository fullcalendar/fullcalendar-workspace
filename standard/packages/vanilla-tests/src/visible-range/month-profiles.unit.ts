import { expect, it, vi } from 'vitest'
import { buildMonthDateProfiles } from '../../../preact/src/date-profile/month-profiles'
import { DateProfile, DateProfileGenerator } from '../../../preact/src/date-profile/DateProfileGenerator'
import { DateEnv } from '../../../preact/src/datelib/env'
import { DateFormatting } from '../../../preact/src/datelib/date-formatting'
import { buildWeekRules } from '../../../preact/src/datelib/week-rules'

const locale = {
  codeArg: 'en', codes: ['en'], week: { dow: 0, doy: 4 },
  simpleNumberFormat: new Intl.NumberFormat('en'), options: {},
}
const env = new DateEnv(
  new DateFormatting({ timeZone: 'UTC', calendarSystem: 'gregory', locale }),
  buildWeekRules(locale.week, undefined, 0),
)

it.each([false, true])('uses the four skip calls independently of trim (fixed weeks %s)', (fixed) => {
  const generator = new DateProfileGenerator({ weekends: false } as any)
  const skip = vi.spyOn(generator, 'skipHiddenDays')
  const trim = vi.spyOn(generator, 'trimHiddenDays').mockImplementation((range) => range)
  const start = env.createMarker('2026-02-01')
  const end = env.createMarker('2026-04-01')
  const profile = { currentRange: { start, end }, activeRange: { start, end: env.createMarker('2026-03-01') } } as DateProfile
  const months = buildMonthDateProfiles(profile, generator.hiddenDays, env, fixed, false)
  expect(months).toHaveLength(2)
  expect(skip).toHaveBeenCalledTimes(8)
  expect(trim).not.toHaveBeenCalled()
  expect(months[0].currentRange).toEqual({ start: env.createMarker('2026-02-02'), end: env.createMarker('2026-02-28') })
  expect(months[0].activeRange).toEqual(months[0].currentRange)
  expect(months[0].renderRange.end).toBe(env.createMarker(fixed ? '2026-03-14' : '2026-02-28'))
  expect(months[1].activeRange).toBeNull()
})
