import { getIslamicCivil } from 'temporal-polyfill/fns/Calendar'
import { createCalendarSystem } from '../datelib/calendar-systems-non-iso'

export default createCalendarSystem('islamic-civil', getIslamicCivil())
