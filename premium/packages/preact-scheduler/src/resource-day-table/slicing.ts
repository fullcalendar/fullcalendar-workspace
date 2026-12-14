import {
  CalendarContext,
  PlainMs,
  DateProfile,
  DateSpan,
  DayCol,
  DaySeries,
  DayTableLane,
  DayTableRange,
  DayTableSeg,
  EventDef,
  EventInteractionState,
  EventStore,
  EventUiBases,
  SliceableProps,
  SlicedEventInteraction,
  SlicedProps,
  TimeGridRange,
  TimeZone,
  buildSectionEventUiBases,
  createEventRangeReuse,
  isDefInLane,
  isSegsEqual,
  isSpanInLane,
  memoize,
  organizeSegsByCol,
  sliceDayTableBusinessHours,
  sliceDayTableDateSelection,
  sliceDayTableEvents,
  sliceDayTableInteraction,
  sliceDayTableNowIndicator,
} from '@fullcalendar/preact/protected-api'
import { Duration } from '@fullcalendar/preact/public-api'
import { useMemo, useState } from 'react'
import { Resource } from '../resource/resource'
import { ResourceDayTableModel, expandNowIndicatorSegs, projectInteraction, projectSegs } from './projection'

/*
The resource views' segs, in the model's view columns. Each of the model's resources gets its own
events, business hours, selection and interactions, sliced in date coordinates with the plain day
table's functions, then put onto its columns. What has no resource ('') goes where resource views
have always put it:
- fg events: nowhere, also without resources
- bg events and the selection: every column, resource and placeholder
- business hours: the placeholders (every resource has its own, falling back to the calendar's)
- drags and resizes: the resource columns, without their metadata, and only alongside a resource's

Each category reslices when its inputs change, the model included. The events keep their eventRange
objects through it (createEventRangeReuse), and the selection, whose range is fabricated with new ids,
is sliced apart from the model, so a resource renamed keeps its select mirror
*/
export function useResourceDayTableSegs<R extends DayTableRange>(
  props: SliceableProps,
  model: ResourceDayTableModel,
  lane: DayTableLane,
  dateProfile: DateProfile,
  nextDayThreshold: Duration | null,
  context: CalendarContext,
): SlicedProps<R> {
  const [caches] = useState(createCaches)
  const { eventStore, eventUiBases, dateSelection } = props
  const { zone } = context.dateEnv
  const events = caches.events(eventStore, eventUiBases, model, lane, dateProfile, nextDayThreshold, zone)
  const selectionKey = getDateSelectionKey(dateSelection, model, lane)
  const selectionSegs = caches.dateSelection(
    selectionKey === null ? null : dateSelection,
    eventUiBases,
    selectionKey ? findResource(model, selectionKey).ui : undefined,
    model.daySeries, model.dayCols, lane, dateProfile, nextDayThreshold, context,
  )

  return {
    fgEventSegs: caches.fg(events.fg) as any,
    bgEventSegs: caches.bg(events.bg) as any,
    businessHourSegs: caches.businessHours(props.businessHours, model, lane, dateProfile, nextDayThreshold, context) as any,
    dateSelectionSegs: caches.projectDateSelection(selectionSegs, selectionKey, model, lane) as any,
    eventDrag: caches.eventDrag(props.eventDrag, eventUiBases, model, lane, dateProfile, nextDayThreshold, zone) as any,
    eventResize: caches.eventResize(props.eventResize, eventUiBases, model, lane, dateProfile, nextDayThreshold, zone) as any,
    eventSelection: caches.eventSelection(props.eventSelection, eventStore, model, lane),
  }
}

function createCaches() {
  const reuse = createEventRangeReuse()

  return {
    events: memoize((
      eventStore: EventStore,
      eventUiBases: EventUiBases,
      model: ResourceDayTableModel,
      lane: DayTableLane,
      dateProfile: DateProfile,
      nextDayThreshold: Duration | null,
      zone: TimeZone,
    ) => {
      const storesByKey = splitEventStore(eventStore, model)
      const segsByKey = mapKeys(model, (key, resource) => sliceDayTableEvents(
        storesByKey[key],
        buildSectionEventUiBases(eventUiBases, resource && resource.ui),
        model.daySeries, model.dayCols, lane, dateProfile, nextDayThreshold, zone,
      ))

      reuse(segsByKey, eventUiBases, mapKeys(model, (key, resource) => resource && resource.ui), zone)

      return {
        fg: projectSegs(mapKeys(model, (key) => segsByKey[key].fg), model, lane, false, false),
        bg: projectSegs(mapKeys(model, (key) => segsByKey[key].bg), model, lane, true, true),
      }
    }),
    fg: memoize(passSegs, isSegsEqual),
    bg: memoize(passSegs, isSegsEqual),
    businessHours: memoize(sliceBusinessHours),
    dateSelection: memoize(sliceDateSelection),
    projectDateSelection: memoize(projectDateSelection),
    eventDrag: memoize(sliceInteraction),
    eventResize: memoize(sliceInteraction),
    eventSelection: memoize(resolveEventSelection),
  }
}

// a reslice that gives the same segs keeps the previous array (see isSegsEqual)
function passSegs(segs: DayTableSeg[]): DayTableSeg[] {
  return segs
}

function sliceBusinessHours(
  businessHours: EventStore,
  model: ResourceDayTableModel,
  lane: DayTableLane,
  dateProfile: DateProfile,
  nextDayThreshold: Duration | null,
  context: CalendarContext,
): DayTableSeg[] {
  return projectSegs(
    mapKeys(model, (key, resource) => sliceDayTableBusinessHours(
      (resource && resource.businessHours) || businessHours,
      model.daySeries, model.dayCols, lane, dateProfile, nextDayThreshold, context,
    )),
    model, lane, false, true,
  )
}

// in date coordinates, under its resource's UI
function sliceDateSelection(
  dateSelection: DateSpan | null,
  eventUiBases: EventUiBases,
  resourceUi: Resource['ui'] | undefined,
  daySeries: DaySeries,
  dayCols: DayCol[],
  lane: DayTableLane,
  dateProfile: DateProfile,
  nextDayThreshold: Duration | null,
  context: CalendarContext,
): DayTableSeg[] {
  return sliceDayTableDateSelection(
    dateSelection,
    buildSectionEventUiBases(eventUiBases, resourceUi),
    daySeries, dayCols, lane, dateProfile, nextDayThreshold, context,
  )
}

function projectDateSelection(
  segs: DayTableSeg[],
  key: string | null,
  model: ResourceDayTableModel,
  lane: DayTableLane,
): DayTableSeg[] {
  return projectSegs(mapKeys(model, (otherKey) => (otherKey === key ? segs : [])), model, lane, true, true)
}

// the resource the selection is in ('' for none). null if it's not in the lane, or its resource isn't the model's
function getDateSelectionKey(dateSelection: DateSpan | null, model: ResourceDayTableModel, lane: DayTableLane): string | null {
  if (dateSelection && isSpanInLane(dateSelection, lane)) {
    let key = dateSelection.resourceId || ''

    if (!key || findResource(model, key)) {
      return key
    }
  }

  return null
}

/*
Each resource's part of a drag or resize: segs from the mutated events whose MUTATED def has the
resource, and the affected instances whose AFFECTED def has it
*/
function sliceInteraction(
  interaction: EventInteractionState | null,
  eventUiBases: EventUiBases,
  model: ResourceDayTableModel,
  lane: DayTableLane,
  dateProfile: DateProfile,
  nextDayThreshold: Duration | null,
  zone: TimeZone,
): SlicedEventInteraction<DayTableRange> | null {
  if (!interaction) {
    return null
  }

  return projectInteraction(
    mapKeys(model, (key, resource) => sliceDayTableInteraction(
      interaction,
      (def) => isDefInLane(def, lane) && getDefKeys(def).indexOf(key) !== -1,
      buildSectionEventUiBases(eventUiBases, resource && resource.ui),
      model.daySeries, model.dayCols, lane, dateProfile, nextDayThreshold, zone,
    )),
    model,
    lane,
  )
}

// the selected instance, if it's in the lane and in one of the model's resources or none
function resolveEventSelection(
  eventSelection: string,
  eventStore: EventStore,
  model: ResourceDayTableModel,
  lane: DayTableLane,
): string {
  let instance = eventSelection && eventStore.instances[eventSelection]
  let def = instance && eventStore.defs[instance.defId]

  if (def && isDefInLane(def, lane)) {
    for (let key of getDefKeys(def)) {
      if (!key || findResource(model, key)) {
        return eventSelection
      }
    }
  }

  return ''
}

// the selected instance, if it's in the lane, whatever its resources
export function resolveLaneEventSelection(eventSelection: string, eventStore: EventStore, lane: DayTableLane): string {
  let instance = eventSelection && eventStore.instances[eventSelection]
  let def = instance && eventStore.defs[instance.defId]

  return def && isDefInLane(def, lane) ? eventSelection : ''
}

// the now indicator's segs by view column (see expandNowIndicatorSegs)
export function useResourceNowIndicatorSegsByCol(
  nowDate: PlainMs,
  model: ResourceDayTableModel,
  dateProfile: DateProfile,
  nextDayThreshold: Duration | null,
  datesAboveResources: boolean,
  isEnabled: boolean,
): TimeGridRange[][] {
  return useMemo(
    () => organizeSegsByCol(
      isEnabled
        ? expandNowIndicatorSegs(sliceDayTableNowIndicator(nowDate, model, dateProfile, nextDayThreshold), model, datesAboveResources)
        : null,
      model.colCount,
    ),
    [isEnabled, nowDate, model, dateProfile, nextDayThreshold, datesAboveResources],
  )
}

// keys
// -------------------------------------------------------------------------------------------------

const NO_RESOURCE_KEYS = ['']

// a def's resource ids, or '' for none
function getDefKeys(def: EventDef): string[] {
  return def.resourceIds.length ? def.resourceIds : NO_RESOURCE_KEYS
}

function findResource(model: ResourceDayTableModel, resourceId: string): Resource | undefined {
  return model.resources.find((resource) => resource.id === resourceId)
}

// per model resource id, then '' (resource null)
function mapKeys<T>(
  model: ResourceDayTableModel,
  func: (key: string, resource: Resource | null) => T,
): { [key: string]: T } {
  let hash: { [key: string]: T } = Object.create(null) // resource ids are user data

  for (let resource of model.resources) {
    hash[resource.id] = func(resource.id, resource)
  }

  hash[''] = func('', null)

  return hash
}

// the defs and their instances, per key (a def in several resources is in each). slicing takes the lane's
function splitEventStore(eventStore: EventStore, model: ResourceDayTableModel): { [key: string]: EventStore } {
  let stores = mapKeys(model, (): EventStore => ({ defs: {}, instances: {} }))

  for (let defId in eventStore.defs) {
    let def = eventStore.defs[defId]

    for (let key of getDefKeys(def)) {
      if (stores[key]) {
        stores[key].defs[defId] = def
      }
    }
  }

  for (let instanceId in eventStore.instances) {
    let instance = eventStore.instances[instanceId]
    let def = eventStore.defs[instance.defId]

    for (let key of getDefKeys(def)) {
      if (stores[key] && stores[key].defs[instance.defId]) {
        stores[key].instances[instanceId] = instance
      }
    }
  }

  return stores
}
