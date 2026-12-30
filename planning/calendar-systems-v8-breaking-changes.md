# Calendar systems · v8 breaking changes

**Planned for v8 only.** Keep the [v7 implementation](calendar-systems-plan.md) backward compatible.

## Default both date arithmetic and labels to Gregorian

In v8, omitting `calendarSystem` or resetting it to `undefined` should behave exactly like
setting `calendarSystem: 'gregory'`. Locale continues to control language, numerals, text
direction and local week rules. It never selects the calendar system.

| App configuration | v7 | v8 |
| --- | --- | --- |
| Persian locale, system omitted | Gregorian months with Persian labels where Intl defaults to Persian | Gregorian months with Gregorian dates displayed in Persian |
| Thai locale, system omitted | Gregorian months with Buddhist years where Intl defaults to Buddhist | Gregorian months with Gregorian years displayed in Thai |
| Explicit Gregorian, ISO or imported system | Selected system | Unchanged |

For example, March 20, 2024 can appear as 1 Farvardin 1403 inside a Gregorian March
grid in v7. In v8 the same cell shows March 20, 2024 in the locale's language and
numerals. The event date and the month boundaries stay put.

## Migration guidance

- Apps that want Gregorian boundaries and matching labels can opt in during v7 with
  `calendarSystem: 'gregory'`. In v8 they can omit it.
- Apps that want Persian month boundaries and labels should import the Persian system
  from their connector and pass it explicitly. This also changes navigation and ranges.
- Apps that intentionally mix calendars can specify Intl's `calendar` on individual
  formats. Preserve those overrides and the locale defaults of standalone `formatDate`
  and `formatRange`. Calendar instance methods inherit the new default.

## Before release

Add an upgrade note for locales with non-Gregorian Intl defaults. Update the v7 omission
and reset assertions for Persian and Thai to match explicit Gregorian. Verify that
switching locales leaves date ranges unchanged. Keep week numbering independent of
`calendarSystem`. This change does not revise locale week data or force ISO weeks.
