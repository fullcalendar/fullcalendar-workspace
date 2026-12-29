// Captions live outside the calendar so they can't be mistaken for dates or events.
function panel(label, view, caption) {
  return `<div class="panel"><strong>${label}</strong><div class="view">${view}</div><div class="caption">${caption}</div></div>`
}

function example(title, ...panels) {
  return `<figure class="example"><figcaption>${title}</figcaption><div class="panels">${panels.join('')}</div></figure>`
}

function calendar(days, events = [], disabled = []) {
  return `<div class="days">${days.map((day, i) =>
    `<div class="day${disabled.includes(i) ? ' disabled' : ''}"><b>${day}</b>${events[i] ? `<span class="bar">${events[i]}</span>` : ''}</div>`
  ).join('')}</div>`
}

function months(position) {
  return `<div class="axis">${calendar(['August', 'September'])}<i class="now" style="left:${position}%"></i></div>`
}

function times(clipped) {
  return `<div class="slats${clipped ? ' clipped' : ''}">
    <div class="dates"><b>Mon 5</b><b>Tue 6</b></div>
    <div>09:00</div><div>09:30</div><div>10:00</div>
    <span class="appointment regular">Checkup</span>
    <span class="appointment short">Review</span>
    <span class="appointment crossing">Consult</span>
  </div>`
}

function row(name, value, active = false) {
  return `<div class="resource"><b>${name}</b><span>${value ? `<span class="${active ? 'bar' : ''}">${value}</span>` : ''}</span></div>`
}

function output(text) {
  return `<div class="output">${text}</div>`
}

const weekdays = ['Mon 5', 'Tue 6', 'Wed 7', 'Thu 8', 'Fri 9']
const june = ['Jun 4', 'Jun 5', 'Jun 6']
const edge = ['May 31', 'Jun 1', 'Jun 2']
const daily = ['09:00', '09:00', '09:00']

export const examples = {
  'p2-month-slots': example('August 31 at midnight · The red line is the now indicator',
    panel('7.2.0 · Unsnapped indicator', months((1 + 2 / 30) * 50), 'The line falls about 7% of the way into September.'),
    panel('Correct position', months(30 / 31 * 50), 'August still has one full day left. The line belongs just inside August.')),

  'p2-last-slot-click': example('TimeGrid · January 2026 · 30-minute rows · Closing time 10:15',
    panel('Decided · Full last row', times(false), 'Both bars stop at 10:15. The blank half-row below them remains visible.'),
    panel('Rejected · Clip the row at closing', times(true), 'The bars are the same height. The grid ends flush with them at 10:15.')),

  'p2-no-valid-date': example('Decided week view · Only Saturday and Sunday are valid, and both are hidden',
    panel('January 2026', calendar(weekdays, [], [0, 1, 2, 3, 4]), 'All five weekdays are disabled. The active range covers zero days.')),

  'p2-visible-range-hidden': example('January 2026 · The app requests only the weekend',
    panel('Requested dates', calendar(['Sat 10', 'Sun 11']), 'The end date, Monday the 12th, is exclusive.'),
    panel('After hiding weekends', output('0 columns'), 'There is no weekday left to draw, even as a disabled column.')),

  'p2-7930-order': example('The app makes weekdays valid again · The server has a 9 am event',
    panel('With the empty-view fix alone', calendar(weekdays.slice(0, 3)), 'The dates return. No request goes out, so the event stays missing until navigation.'),
    panel('With fetching fixed too', calendar(weekdays.slice(0, 3), ['09:00']), 'The option change requests the new range. The event appears when the server responds.')),

  'p3-api-moves-locked': example('After the app moves Prep one day later · Review is locked',
    panel('A · Both move', calendar(weekdays.slice(0, 4), ['', 'Prep', '', 'Review']), 'Prep moves to Tuesday and Review moves to Thursday. They stay two days apart.'),
    panel('B · Only Prep moves (7.2.0)', calendar(weekdays.slice(0, 4), ['', 'Prep', 'Review']), 'Prep moves to Tuesday. Review stays on Wednesday, one day after Prep.')),

  'p3-unloaded-resource': example('timeGridWeek · Drag from 9 to 10 am · eventAllow always returns false',
    panel('Assigned to A · Room loaded', row('09:00', 'Booking', true) + row('10:00'), 'The calendar calls eventAllow. The booking stays at 9 am.'),
    panel('Assigned to ZZ · Room missing', row('09:00') + row('10:00', 'Booking', true), 'Validation skips the booking entirely. It moves to 10 am.')),

  'p3-no-resource-view': example('7.2.0 before the fix · Select the occupied hour with Scheduler installed',
    panel('Meeting has no resource', row('09:00', 'Meeting', true) + row('10:00'), 'Selecting 9 am is refused.'),
    panel('Meeting belongs to Room A', row('09:00', 'Meeting', true) + row('10:00'), 'Selecting 9 am succeeds. The room assignment is invisible in this view.')),

  'p3-setprop-warning': example('Follow the warning to move a meeting from Room A to Room B',
    panel('A · Suggest setResources', row('Room A') + row('Room B', 'Meeting', true), 'Calling the suggested method actually reassigns the meeting.'),
    panel('B · Keep setExtendedProp', row('Room A', 'Meeting', true) + row('Room B'), 'That writes custom data. The meeting stays assigned to A.')),

  'p3-drag-resize': example('Drag Review from Monday to Wednesday · The app changes an option before release',
    panel('7.2.0 · Reports a transfer', calendar(weekdays.slice(0, 3), ['', '', 'Review']), 'Review looks right, but eventReceive fires. An app that creates a record on receipt can duplicate it.'),
    panel('Phase 3 · Reports a move', calendar(weekdays.slice(0, 3), ['', '', 'Review']), 'The same move fires eventDrop. The app can save the new date on the original record.')),

  'p4-theme-props': example('Copied component · Event classes after setOption(\'eventClass\', \'b\')',
    panel('A · Replace the classes', output('<b>b</b>'), 'Only the new class survives. Which styles disappear depends on the theme.'),
    panel('B · Keep merging for now', output('theme-top theme-dayGrid <b>b</b>'), 'Styles supplied by the copied component remain.')),

  'p4-timezone-resources': example('Example source · The server lists rooms in the requested time zone',
    panel('A · Refetch rooms for Paris', row('Paris', 'New room list'), 'The server receives the new zone and can return different rooms.'),
    panel('B · Keep the New York results', row('New York', 'Old room list'), 'Events refresh. The room list still comes from the New York request.')),

  'p4-early-occurrences': example('Return to June 4–6 · Daily meeting · The last request is still pending',
    panel('A · Show cached meetings', calendar(june, daily), 'All three cached meetings appear immediately. Both paths agree after loading.'),
    panel('B · Match gotoDate', calendar(june, ['09:00']), 'Only the first occurrence is visible while loading.')),

  'p4-third-review': example('One of six cases · App code throws while transforming an event',
    panel('Without recovery', output('Request finished<br>loading = <b>true</b>'), 'The loading spinner can stay on forever.'),
    panel('With recovery', output('Request finished<br>loading = <b>false</b>'), 'The calendar finishes the failed request. Other sources can still load.')),

  'x-edge-starts': example('Step back one day from June 1–3 · The new request is still pending',
    panel('A · Preserve 7.2.0 behavior', calendar(edge, daily), 'The daily meeting is already visible on May 31.'),
    panel('B · Keep the branch behavior', calendar(edge, ['', '09:00', '09:00']), 'May 31 looks free until the request finishes.')),

  'x-negative-part-day': example('Right-to-left Timeline · The pointer is just inside the August 12 slot',
    panel('Magnified boundary', '<div class="axis">' + calendar(['Aug 13', 'Aug 12']) + '<i class="pointer" aria-hidden="true">▲</i></div>', 'The triangle marks the hit. The gap to the border is exaggerated so you can see which cell contains it.'),
    panel('Date returned for that hit', row('A · Branch', 'August 12') + row('B · 7.2.0', 'August 11'), 'Only a tiny fraction of tested pointer positions land this close to an edge.')),

  'x-setoption-undefined': example('The app calls setOption(\'firstDay\', undefined)',
    panel('A · Store undefined', output('firstDay = undefined'), 'The calendar stays responsive. Restoring the default is a separate fix.'),
    panel('B · Restore 7.2.0', output('Exception'), 'The calendar stops responding.'),
    panel('C · Reset now', output('Default first day'), 'The calendar uses the default for the locale.')),

  'x-proto-resource': example('A collapsed resource tree · The parent has the ID “constructor”',
    panel('A · Parent only', row('Parent', 'Workshop'), 'Bench 1 should appear only when the parent is expanded.'),
    panel('B · Child visible', row('Parent', 'Workshop') + row('↳ Child', 'Bench 1'), 'The child leaks into the initial view.')),

  'x-events-read-twice': example('One event · Its title getter returns Draft on the first read and Final on the second',
    panel('A · Two reads', calendar(['Mon 5'], ['Final']), 'A changing getter can change the title. Plain data renders identically.'),
    panel('B · One read', calendar(['Mon 5'], ['Draft']), 'The title comes from the first read.')),

  'x-preact10-switch': example('Which compatibility code ships in each build?',
    panel('A · With a build switch', row('Vanilla', 'Preact 11 only') + row('Preact', 'Preact 10 + 11'), 'Only Vanilla gets smaller. Apps that supply Preact 10 keep support.'),
    panel('B · One build path', row('Vanilla', 'Preact 10 + 11') + row('Preact', 'Preact 10 + 11'), 'Vanilla bundles Preact 11, so the older code never runs there.')),
}
