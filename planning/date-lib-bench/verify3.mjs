import * as I from 'temporal-polyfill/fns/Instant'
import * as D from 'temporal-polyfill/fns/PlainDate'
import * as P from 'temporal-polyfill/fns/PlainDateTime'
import * as T from 'temporal-polyfill/fns/PlainTime'
import * as Du from 'temporal-polyfill/fns/Duration'
import * as C from 'temporal-polyfill/fns/Calendar'
const g = C.getBasic
const tryit = (label, fn) => { try { console.log(label, fn()) } catch (e) { console.log(label, 'REJECT:', e.constructor.name, String(e.message).slice(0, 60)) } }
for (const s of ['2018-06-08', '2018-06', '2018', ' 2018-06-08', '2018-06-08 09:00', '2018-06-08T09:00', '2018-06-08T00:00:00Z', '2018-06-08T09:00:00+02:00', '2018-02-30', '20180608']) {
  tryit('PD  ' + JSON.stringify(s), () => D.toString(D.fromString(s, g)))
  tryit('PDT ' + JSON.stringify(s), () => P.toString(P.fromString(s, g)))
}
for (const s of ['2018-06-08T09:00:00Z', '2018-06-08T09:00:00+02:00', '2018-06-08 09:00Z', '2018-06-08T09:00']) tryit('Inst ' + JSON.stringify(s), () => I.toString(I.fromString(s)))
for (const s of ['26:00', '-02:00', '08:00']) tryit('PT ' + s, () => T.toString(T.fromString(s)))
for (const s of ['01:00', 'PT1H']) tryit('Dur ' + s, () => Du.toString(Du.fromString(s)))
const RE = /^\s*(\d{4})(-(\d{2})(-(\d{2})([T ](\d{2}):(\d{2})(:(\d{2})(\.(\d+))?)?(Z|(([-+])(\d{2})(:?(\d{2}))?))?)?)?)?$/
const N = 100000; let sink = 0
function t(name, fn) { fn(); const s = performance.now(); fn(); console.log(name, (performance.now() - s).toFixed(1) + 'ms') }
const inputs = ['2024-01-10', '2024-01-10T09:30:00', '2024-01-10 09:30', '2024-01-10T09:30:00Z']
t('regex + Date.UTC          ', () => { for (let i = 0; i < N; i++) { const m = RE.exec(inputs[i & 3]); sink += Date.UTC(+m[1], (m[3] || 1) - 1, +(m[5] || 1), +(m[7] || 0), +(m[8] || 0), +(m[10] || 0)) } })
t('regex + PlainX.create     ', () => { for (let i = 0; i < N; i++) { const m = RE.exec(inputs[i & 3]); sink += m[6] ? P.create(+m[1], +m[3], +m[5], +m[7], +m[8], +(m[10] || 0)).day : D.create(+m[1], +m[3], +m[5]).day } })
t('regex pre-pass + fromString', () => { for (let i = 0; i < N; i++) { const s = inputs[i & 3].replace(' ', 'T'); const m = RE.exec(s); sink += m[13] ? I.fromString(s).epochMilliseconds : m[6] ? P.fromString(s, g).day : D.fromString(s, g).day } })
console.log(sink > 0)
