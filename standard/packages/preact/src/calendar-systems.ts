import * as Calendar from 'temporal-polyfill/fns/Calendar'
import { createCalendarSystem } from './datelib/calendar-systems-non-iso'

export const buddhist = /* @__PURE__ */ createCalendarSystem('buddhist', Calendar.getBuddhist)
export const chinese = /* @__PURE__ */ createCalendarSystem('chinese', Calendar.getChinese)
export const coptic = /* @__PURE__ */ createCalendarSystem('coptic', Calendar.getCoptic)
export const dangi = /* @__PURE__ */ createCalendarSystem('dangi', Calendar.getDangi)
export const ethiopic = /* @__PURE__ */ createCalendarSystem('ethiopic', Calendar.getEthiopic)
export const ethiopicAmeteAlem = /* @__PURE__ */ createCalendarSystem('ethioaa', Calendar.getEthiopicAmeteAlem)
export const hebrew = /* @__PURE__ */ createCalendarSystem('hebrew', Calendar.getHebrew)
export const indian = /* @__PURE__ */ createCalendarSystem('indian', Calendar.getIndian)
export const islamicCivil = /* @__PURE__ */ createCalendarSystem('islamic-civil', Calendar.getIslamicCivil)
export const islamicTabular = /* @__PURE__ */ createCalendarSystem('islamic-tbla', Calendar.getIslamicTabular)
export const islamicUmmAlQura = /* @__PURE__ */ createCalendarSystem('islamic-umalqura', Calendar.getIslamicUmmAlQura)
export const japanese = /* @__PURE__ */ createCalendarSystem('japanese', Calendar.getJapanese)
export const persian = /* @__PURE__ */ createCalendarSystem('persian', Calendar.getPersian)
export const roc = /* @__PURE__ */ createCalendarSystem('roc', Calendar.getROC)
