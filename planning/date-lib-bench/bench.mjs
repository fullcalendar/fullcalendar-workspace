import * as P from 'temporal-polyfill/fns/PlainDateTime'
import * as I from 'temporal-polyfill/fns/Instant'
const N = 200000
function t(name, fn) { fn(); const s = performance.now(); fn(); console.log(name, (performance.now() - s).toFixed(1) + 'ms') }
const d0 = new Date(Date.UTC(2024, 0, 10, 9, 30))
function addDaysDate(m, n) { const r = new Date(m.valueOf()); r.setUTCDate(r.getUTCDate() + n); return r }
t('Date addDays', () => { let m = d0; for (let i = 0; i < N; i++) m = addDaysDate(d0, i % 400) })
const p0 = P.create(2024, 1, 10, 9, 30)
t('PDT addDays', () => { let m; for (let i = 0; i < N; i++) m = P.addDays(p0, i % 400) })
t('Date compare', () => { let c = 0; const d1 = addDaysDate(d0, 3); for (let i = 0; i < N; i++) c += d0 < d1 ? 1 : 0 })
const p1 = P.addDays(p0, 3)
t('PDT compare', () => { let c = 0; for (let i = 0; i < N; i++) c += P.compare(p0, p1) })
t('Date diffDays', () => { let c = 0; const d1 = addDaysDate(d0, 3); for (let i = 0; i < N; i++) c += (d1 - d0) / 864e5 })
t('PDT diffDays', () => { let c = 0; for (let i = 0; i < N; i++) c += P.diffDays(p0, p1) })
t('PDT addMonths', () => { let m; for (let i = 0; i < N; i++) m = P.addMonths(p0, i % 40) })
const f1 = new Intl.DateTimeFormat('en', { timeZone: 'America/New_York', weekday: 'short', day: 'numeric' })
t('Intl fmt', () => { for (let i = 0; i < N / 10; i++) f1.formatToParts(d0.valueOf() + i * 864e5) })
const f2 = I.createFormat('en', { timeZone: 'America/New_York', weekday: 'short', day: 'numeric' })
const inst = I.fromEpochMilliseconds(d0.valueOf())
t('Instant fmt', () => { for (let i = 0; i < N / 10; i++) f2.formatToParts(inst) })
const f3 = P.createFormat('en', { weekday: 'short', day: 'numeric' })
t('PDT fmt', () => { for (let i = 0; i < N / 10; i++) f3.formatToParts(p0) })
