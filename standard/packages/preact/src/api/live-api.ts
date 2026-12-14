import type { CalendarData } from '../store/data-types'
import type { CalendarContext } from '../context/CalendarContext'
import type { CalendarApiImpl } from './CalendarApiImpl'

/*
The base of EventApi, ResourceApi and EventSourceApi objects. Each event, resource and source has one in its
calendar, which is the same object as long as that exists. What it's about is a record in the calendar's state.
A change replaces the record, and the object takes the new one
*/
export abstract class LiveApi<Store> {
  _calendarApi: CalendarApiImpl
  _isLive = false // is it the one object? Otherwise it's a copy from a moment, or its record is gone
  _revision = 0 // changes with the record, for rendering

  constructor(
    context: CalendarContext,
    public _id: string, // internal
  ) {
    this._calendarApi = context.calendarApi
  }

  get _context(): CalendarContext & CalendarData { return this._calendarApi.getCurrentData() }

  // takes the current record, or keeps the last one if it's gone. Returns whether it's there
  abstract _takeRecord(store: Store): boolean
}

/*
A calendar's live objects of one type. They're made when first asked for, and forgotten when their record is gone
*/
export class LiveApis<Store, Api extends LiveApi<Store>> {
  private apis = new Map<string, Api>()
  private addedIds = new Set<string>() // of those whose records may still be queued
  private store?: Store // that they have their records from

  constructor(
    private calendarApi: CalendarApiImpl,
    private getStore: (data: CalendarData) => Store,
  ) {
    calendarApi._liveApis.push(this)
  }

  // `create` is only called if there's none. If the record isn't in the calendar, it makes a copy that isn't live
  get(id: string, create: () => Api): Api {
    let api = this.apis.get(id)

    if (!api) {
      api = create()

      if (api._takeRecord(this.getStore(this.calendarApi.getCurrentData()))) {
        api._isLive = true
        this.apis.set(id, api)
      }
    }

    return api
  }

  // those that were already made
  getMade(ids: string[]): Api[] {
    return ids.map((id) => this.apis.get(id)).filter(Boolean)
  }

  // before their records are put in the calendar
  add(...apis: Api[]): void {
    for (let api of apis) {
      if (!this.apis.has(api._id)) {
        this.apis.set(api._id, api)
      }

      this.addedIds.add(api._id) // also if it's there, since its removal may be queued before
    }
  }

  // after each change of the calendar's data, before anything else can read it
  sync(data: CalendarData): void {
    let store = this.getStore(data)

    if (store !== this.store) {
      this.store = store

      for (let [id, api] of this.apis) {
        api._isLive = api._takeRecord(store)

        if (!api._isLive && !this.addedIds.has(id)) {
          this.apis.delete(id)
        }
      }
    }
  }

  // when no more changes are queued. Forgets those that were added in vain, like an occurrence that's out of view
  settle(): void {
    for (let id of this.addedIds) {
      if (!this.apis.get(id)._isLive) {
        this.apis.delete(id)
      }
    }

    this.addedIds.clear()
  }
}

// for a render hook's renderProps. Changes with the data of its event and resource, which stay the same objects
export function getRevision(renderProps: any): number {
  return (renderProps.event?._revision || 0) + (renderProps.resource?._revision || 0)
}
