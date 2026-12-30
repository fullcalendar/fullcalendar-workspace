import { getPersian } from 'temporal-polyfill/fns/Calendar'
import { createCalendarSystem } from '../datelib/calendar-systems-non-iso'

export default createCalendarSystem('persian', getPersian())
