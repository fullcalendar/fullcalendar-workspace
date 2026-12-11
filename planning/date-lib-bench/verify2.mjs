import * as I from 'temporal-polyfill/fns/Instant'
import * as D from 'temporal-polyfill/fns/PlainDate'
import * as P from 'temporal-polyfill/fns/PlainDateTime'
const ms = Date.UTC(2024, 5, 15, 12)
const inst = I.fromEpochMilliseconds(ms)
const f = (o) => I.createFormat('en', { timeZone: 'UTC', ...o }).format(inst)
console.log('padded empty:', f({ year: 'numeric', month: 'numeric', day: 'numeric' }), '| Intl:', new Intl.DateTimeFormat('en', { timeZone: 'UTC' }).format(ms))
console.log('hour only:', f({ hour: 'numeric' }), '| Intl:', new Intl.DateTimeFormat('en', { timeZone: 'UTC', hour: 'numeric' }).format(ms))
console.log('weekday only:', f({ weekday: 'long' }), '| Intl:', new Intl.DateTimeFormat('en', { timeZone: 'UTC', weekday: 'long' }).format(ms))
console.log('tzName only:', f({ timeZoneName: 'shortOffset' }), '| Intl:', new Intl.DateTimeFormat('en', { timeZone: 'UTC', timeZoneName: 'shortOffset' }).format(ms))
for (const s of ['2018-02-30']) { try { console.log(s, D.toString(D.fromString(s))) } catch (e) { console.log(s, 'REJECT') } }
console.log('today marker for 2018-02-30:', new Date(Date.UTC(2018, 1, 30)).toISOString())
// speed: regex parse vs regex pre-pass + Temporal
const RE = /^\s*(\d{4})(-?(\d{2})(-?(\d{2})([T ](\d{2}):?(\d{2})(:?(\d{2})(\.(\d+))?)?(Z|(([-+])(\d{2})(:?(\d{2}))?))?)?)?)?$/
const N = 100000; let sink = 0
function t(name, fn) { fn(); const s = performance.now(); fn(); console.log(name, (performance.now() - s).toFixed(1) + 'ms') }
const inputs = ['2024-01-10', '2024-01-10T09:30:00', '2024-01-10 09:30', '2024-01-10T09:30:00Z']
t('regex + Date.UTC', () => { for (let i = 0; i < N; i++) { const m = RE.exec(inputs[i & 3]); sink += Date.UTC(+m[1], (m[3] || 1) - 1, +(m[5] || 1), +(m[7] || 0), +(m[8] || 0), +(m[10] || 0)) } })
t('regex pre-pass + Temporal', () => { for (let i = 0; i < N; i++) { const s = inputs[i & 3].trim().replace(' ', 'T'); const m = RE.exec(s); sink += m[13] ? I.epochMilliseconds(I.fromString(s.length === 16 ? s + ':00' : s)) : m[6] ? P.fromString(s).day : D.fromString(s).day } })
console.log(sink > 0)
