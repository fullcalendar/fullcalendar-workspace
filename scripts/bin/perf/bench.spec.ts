import { it } from 'vitest'
import { initCalendar, buildCalendarOptions } from '@fullcalendar-tests/standard/src/lib/calendar'
import { waitForSettle } from '@fullcalendar-tests/standard/src/lib/settle'

/*
Timing benchmark, run as a Vitest browser spec. Copy into premium/packages/vanilla-scheduler-tests/src/
(of each checkout being compared), run, then delete:
  pnpm exec vitest run --project browser src/bench.spec.ts            (Preact)
  FORCE_REACT=1 pnpm exec vitest run --project browser src/bench.spec.ts
Prints BENCH lines: scenario | median ms inside the call (sync) | median ms until settled (frame-rounded)
*/

function median(a: number[]) { const s = [...a].sort((x, y) => x - y); return s[s.length >> 1] }

async function measure(label: string, n: number, action: (i: number) => void) {
  const sync: number[] = []; const settle: number[] = []
  for (let i = 0; i < n; i++) {
    const t0 = performance.now(); action(i); const t1 = performance.now()
    await waitForSettle(); const t2 = performance.now()
    sync.push(t1 - t0); settle.push(t2 - t0)
  }
  console.log(`BENCH ${label} | sync ${median(sync).toFixed(1)} | settle ${median(settle).toFixed(1)}`)
}

function events(n: number, days: number, resources = 0) {
  return Array.from({ length: n }, (_, i) => ({
    id: String(i), title: `Event ${i}`,
    start: `2024-01-${String(1 + (i % days)).padStart(2, '0')}T${String(8 + (i % 9)).padStart(2, '0')}:00:00`,
    end: `2024-01-${String(1 + (i % days)).padStart(2, '0')}T${String(9 + (i % 9)).padStart(2, '0')}:30:00`,
    ...(resources ? { resourceId: 'r' + (i % resources) } : {}),
  }))
}

// as `events`, but as exact instants, a minute later each time, so that every one is parsed
let instantShift = 0
function instantEvents(n: number, days: number) {
  instantShift++
  return events(n, days).map((event) => ({
    ...event,
    start: new Date(Date.parse(event.start + 'Z') + instantShift * 60000).toISOString(),
    end: new Date(Date.parse(event.end + 'Z') + instantShift * 60000).toISOString(),
  }))
}

// gives all the options again with a new array, one item in it changed, as React does
function changeOneOf(options: any, name: 'events' | 'resources') {
  let items = options[name]
  return (c: any, i: number) => {
    items = items.map((item: any, j: number) => (j === (i * 7) % items.length ? { ...item, title: 'changed ' + i } : item))
    c.resetOptions(buildCalendarOptions({ ...options, [name]: items }))
  }
}

it('bench', { timeout: 300000 }, async () => {
  const monthOptions = { initialView: 'dayGridMonth', initialDate: '2024-01-10', events: events(300, 28), dayMaxEvents: true }
  const timelineOptions = {
    initialView: 'resourceTimelineWeek', initialDate: '2024-01-01',
    resources: Array.from({ length: 60 }, (_, i) => ({ id: 'r' + i, title: 'Resource ' + i })), events: events(400, 7, 60),
  }
  const scenarios: Array<[string, any, (c: any, i: number) => void]> = [
    ['dayGridMonth 300ev next/prev', { initialView: 'dayGridMonth', initialDate: '2024-01-10', events: events(300, 28), dayMaxEvents: true },
      (c, i) => (i % 2 ? c.prev() : c.next())],
    ['dayGridMonth 300ev setProp', { initialView: 'dayGridMonth', initialDate: '2024-01-10', events: events(300, 28), dayMaxEvents: true },
      (c, i) => c.getEventById(String(i * 7)).setProp('title', 'changed ' + i)],
    ['timeGridWeek 150ev next/prev', { initialView: 'timeGridWeek', initialDate: '2024-01-03', events: events(150, 7) },
      (c, i) => (i % 2 ? c.prev() : c.next())],
    ['timeGridWeek 150ev setProp', { initialView: 'timeGridWeek', initialDate: '2024-01-03', events: events(150, 7) },
      (c, i) => c.getEventById(String(i * 5)).setProp('title', 'changed ' + i)],
    ['resourceTimelineWeek 60res 400ev next/prev', {
      initialView: 'resourceTimelineWeek', initialDate: '2024-01-01',
      resources: Array.from({ length: 60 }, (_, i) => ({ id: 'r' + i, title: 'Resource ' + i })), events: events(400, 7, 60),
    }, (c, i) => (i % 2 ? c.prev() : c.next())],
    ['resourceTimelineWeek 60res 400ev setProp', {
      initialView: 'resourceTimelineWeek', initialDate: '2024-01-01',
      resources: Array.from({ length: 60 }, (_, i) => ({ id: 'r' + i, title: 'Resource ' + i })), events: events(400, 7, 60),
    }, (c, i) => c.getEventById(String(i * 9)).setProp('title', 'changed ' + i)],
    ['dayGridMonth 300ev events, one changed', monthOptions, changeOneOf(monthOptions, 'events')],
    ['resourceTimelineWeek 60res 400ev events, one changed', timelineOptions, changeOneOf(timelineOptions, 'events')],
    ['resourceTimelineWeek 60res 400ev resources, one changed', timelineOptions, changeOneOf(timelineOptions, 'resources')],
    ['timeGridWeek 150ev refetchEvents, unchanged', {
      initialView: 'timeGridWeek', initialDate: '2024-01-03',
      events: (_info: any, success: any) => success(events(150, 7)),
    }, (c) => c.refetchEvents()],
    ['resourceTimelineWeek 60res 400ev refetchEvents, unchanged', {
      ...timelineOptions, events: (_info: any, success: any) => success(events(400, 7, 60)),
    }, (c) => c.refetchEvents()],
  ]
  // the scenarios above are in UTC. these depend most on the time zone
  for (const timeZone of ['local', 'America/New_York']) {
    const week = { initialView: 'timeGridWeek', initialDate: '2024-01-03', timeZone }
    scenarios.push(
      [`timeGridWeek 150ev next/prev, ${timeZone}`, { ...week, events: events(150, 7) },
        (c, i) => (i % 2 ? c.prev() : c.next())],
      [`timeGridWeek 150ev refetchEvents, new instants, ${timeZone}`, {
        ...week, events: (_info: any, success: any) => success(instantEvents(150, 7)),
      }, (c) => c.refetchEvents()],
      [`resourceTimelineWeek 60res 400ev next/prev, ${timeZone}`, { ...timelineOptions, timeZone },
        (c, i) => (i % 2 ? c.prev() : c.next())],
    )
  }
  for (const [label, options, action] of scenarios) {
    // initial render
    const inits: number[] = []
    for (let r = 0; r < 5; r++) {
      const t0 = performance.now(); const c = initCalendar(options); const t1 = performance.now()
      await waitForSettle(); const t2 = performance.now()
      inits.push(t2 - t0); if (r < 4) { c.destroy() } else {
        console.log(`BENCH ${label} INIT | sync ${(t1 - t0).toFixed(1)} | settle ${median(inits).toFixed(1)}`)
        for (let w = 0; w < 3; w++) { action(c, w); await waitForSettle() } // warm up
        await measure(label, 20, (i) => action(c, i + 3))
        c.destroy()
      }
    }
  }
})
