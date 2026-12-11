import * as D from 'temporal-polyfill/fns/PlainDate'
import * as P from 'temporal-polyfill/fns/PlainDateTime'
import * as C from 'temporal-polyfill/fns/Calendar'
const N = 200000
function t(name, fn) { fn(); const s = performance.now(); fn(); console.log(name.padEnd(28), (performance.now() - s).toFixed(1) + 'ms') }
const d0 = new Date(Date.UTC(2024, 0, 10))
function addDaysDate(m, n) { const r = new Date(m.valueOf()); r.setUTCDate(r.getUTCDate() + n); return r }
function addMonthsDate(m, n) { const r = new Date(m.valueOf()); r.setUTCMonth(r.getUTCMonth() + n); return r }
t('Date addDays', () => { for (let i = 0; i < N; i++) addDaysDate(d0, i % 400) })
t('Date addMonths', () => { for (let i = 0; i < N; i++) addMonthsDate(d0, i % 40) })
const pd = D.create(2024, 1, 10)
t('PlainDate addDays', () => { for (let i = 0; i < N; i++) D.addDays(pd, i % 400) })
t('PlainDate addMonths', () => { for (let i = 0; i < N; i++) D.addMonths(pd, i % 40) })
const pdt = P.create(2024, 1, 10, 9, 30)
t('PlainDateTime addDays', () => { for (let i = 0; i < N; i++) P.addDays(pdt, i % 400) })
const ph = D.withCalendar(pd, C.getHebrew())
t('PlainDate hebrew addDays', () => { for (let i = 0; i < N / 10; i++) D.addDays(ph, i % 400) })
t('PlainDate hebrew addMonths', () => { for (let i = 0; i < N / 10; i++) D.addMonths(ph, i % 40) })
t('PlainDate hebrew startOfMonth', () => { for (let i = 0; i < N / 10; i++) D.startOfMonth(ph) })
const pd1 = D.addDays(pd, 5)
t('PlainDate compare', () => { for (let i = 0; i < N; i++) D.compare(pd, pd1) })
