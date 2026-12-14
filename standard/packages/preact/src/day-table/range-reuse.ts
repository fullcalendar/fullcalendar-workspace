import { rangesEqual } from '../datelib/date-range'
import { TimeZone } from '../datelib/time-zone'
import { EventRenderRange, buildEventRangeKey } from '../event-segs/event-ranges'
import { EventUi, EventUiBases } from '../events/event-ui'
import { DayTableEventSegs } from './slice-ranges'

/*
Gives resliced events back their previous eventRange objects. Reslicing (a new store or model) makes
new ranges, but the event components are memoized on their eventRange, so its identity decides how
often the *Class hooks run (planning/phase-7b-day-table-plan.md §1.4). Segs come by key: '' in the plain
views, each resource's id and '' in the resource views. A key's range is reused when it comes from the
same def and instance (or is the same inverse-background piece), under the same UI bases and key UI,
in the same time zone, with the same dates. Ranges missing from the latest slicing are forgotten
*/
export type EventRangeReuse = (
  segsByKey: { [key: string]: DayTableEventSegs },
  eventUiBases: EventUiBases,
  uiByKey: { [key: string]: EventUi | undefined },
  zone: TimeZone,
) => void

interface ReusableRange {
  eventRange: EventRenderRange
  eventUiBases: EventUiBases
  keyUi: EventUi | undefined
  zone: TimeZone
}

export function createEventRangeReuse(): EventRangeReuse {
  let prevById: { [id: string]: ReusableRange } = {}

  return (segsByKey, eventUiBases, uiByKey, zone) => {
    let byId: { [id: string]: ReusableRange } = {}

    for (let key in segsByKey) {
      let keyUi = uiByKey[key]
      let { fg, bg } = segsByKey[key]

      for (let seg of fg.concat(bg)) {
        let id = key + ':' + buildEventRangeKey(seg.eventRange)
        let entry = byId[id]

        if (!entry) {
          let prev = prevById[id]

          entry = byId[id] = (
            prev &&
            prev.eventUiBases === eventUiBases &&
            prev.keyUi === keyUi &&
            prev.zone === zone &&
            isEventRangeSame(prev.eventRange, seg.eventRange)
          ) ? prev : { eventRange: seg.eventRange, eventUiBases, keyUi, zone }
        }

        seg.eventRange = entry.eventRange
      }
    }

    prevById = byId
  }
}

function isEventRangeSame(eventRange0: EventRenderRange, eventRange1: EventRenderRange): boolean {
  return eventRange0.def === eventRange1.def &&
    eventRange0.instance === eventRange1.instance &&
    eventRange0.isStart === eventRange1.isStart &&
    eventRange0.isEnd === eventRange1.isEnd &&
    rangesEqual<number>(eventRange0.range, eventRange1.range)
}
