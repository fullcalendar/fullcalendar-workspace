import { CalendarOptions, joinClassNames, PluginInput } from 'fullcalendar'
import classicThemePlugin from 'fullcalendar/themes/classic'
import interactionPlugin from 'fullcalendar/interaction'
import dayGridPlugin from 'fullcalendar/daygrid'
import timeGridPlugin from 'fullcalendar/timegrid'
import listPlugin from 'fullcalendar/list'
import multiMonthPlugin from 'fullcalendar/multimonth'
import scrollGridPlugin from 'fullcalendar-scheduler/scrollgrid'
import timelinePlugin from 'fullcalendar-scheduler/timeline'
import resourceTimelinePlugin from 'fullcalendar-scheduler/resource-timeline'
import resourceDayGridPlugin from 'fullcalendar-scheduler/resource-daygrid'
import resourceTimeGridPlugin from 'fullcalendar-scheduler/resource-timegrid'

/*
The plugins the DOM snapshot fixtures render with: the ones the Karma suites had, in the same order, so
recordings stay comparable to the Karma-era ones. Calendars are constructed directly with these instead
of through initCalendar, which would add the Vitest suites' `test-part-*` marker classes and defaults.

The two theme-for-tests plugins are copies of the Karma suites' (deleted from the test packages when
they moved to Vitest). They add semantic `fc-*` classnames that the fixtures find elements by.
*/

// Karma's standard/packages/vanilla-tests/src/lib/theme-for-tests.ts
// -------------------------------------------------------------------------------------------------

const dayRowCommonClasses: CalendarOptions = {
  dayCellClass: 'fc-daygrid-day',
  dayCellTopClass: 'fc-daygrid-day-header',
  dayCellTopInnerClass: (info) => joinClassNames(
    'fc-daygrid-day-number',
    info.monthText && 'fc-daygrid-month-start',
  ),
  rowEventClass: 'fc-daygrid-event fc-daygrid-block-event',
  listItemEventClass: 'fc-daygrid-event fc-daygrid-dot-event',
  rowMoreLinkClass: 'fc-daygrid-more-link',
}

const themeForTestsPlugin = {
  name: 'theme-for-tests',
  optionDefaults: {
    headerToolbar: {
      start: 'title',
      end: 'today prev,next',
    },
    className: 'fc',
    toolbarClass: 'fc-toolbar',
    headerToolbarClass: 'fc-header-toolbar',
    footerToolbarClass: 'fc-footer-toolbar',
    toolbarSectionClass: 'fc-toolbar-section',
    toolbarTitleClass: 'fc-toolbar-title',
    viewClass: (info) => joinClassNames(
      'fc-view',
      `fc-${info.view.type}-view`,
    ),
    buttonClass: (info) => joinClassNames(
      'fc-button',
      `fc-${info.name}-button`,
    ),
    buttonGroupClass: 'fc-button-group',
    popoverClass: 'fc-more-popover',
    popoverCloseClass: 'fc-popover-close',
    navLinkClass: 'fc-navlink',
    nonBusinessHoursClass: 'fc-non-business',
    highlightClass: 'fc-highlight',
    backgroundEventClass: 'fc-bg-event',
    eventClass: (info) => joinClassNames(
      'fc-event',
      info.isMirror && 'fc-event-mirror',
      info.isStart && 'fc-event-start',
      info.isEnd && 'fc-event-end',
      info.isPast && 'fc-event-past',
      info.isFuture && 'fc-event-future',
    ),
    eventTimeClass: 'fc-event-time',
    eventTitleClass: 'fc-event-title',
    eventBeforeClass: (info) => joinClassNames(
      info.isStartResizable && 'fc-event-resizer fc-event-resizer-start',
    ),
    eventAfterClass: (info) => joinClassNames(
      info.isEndResizable && 'fc-event-resizer fc-event-resizer-end',
    ),
    dayHeaderClass: (info) => joinClassNames(
      getDayClass(info),
      info.inPopover && 'fc-popover-header',
    ),
    dayHeaderInnerClass: (info) => joinClassNames(
      info.inPopover && 'fc-popover-title',
    ),
    dayCellClass: (info) => getDayClass(info),
    slotHeaderClass: (info) => getSlotClass(info),
    slotLaneClass: (info) => getSlotClass(info),
  },
  views: {
    dayGrid: {
      ...dayRowCommonClasses,
      viewClass: 'fc-daygrid',
      tableHeaderClass: 'fc-daygrid-header',
      tableBodyClass: 'fc-daygrid-body',
      inlineWeekNumberClass: 'fc-daygrid-week-number',
    },
    timeGrid: {
      ...dayRowCommonClasses,
      viewClass: 'fc-timegrid',
      tableHeaderClass: 'fc-timegrid-header',
      tableBodyClass: 'fc-timegrid-body',
      columnMoreLinkClass: 'fc-timegrid-more-link',
      weekNumberHeaderClass: 'fc-timegrid-axis',
      weekNumberHeaderInnerClass: 'fc-timegrid-axis-inner',
      allDayHeaderClass: 'fc-timegrid-allday-header fc-timegrid-axis',
      slotHeaderClass: (info) => joinClassNames(
        'fc-timegrid-slot-label',
        'fc-timegrid-axis',
        getTimeGridSlotClass(info),
      ),
      slotLaneClass: (info) => joinClassNames(
        'fc-timegrid-slot-lane',
        getTimeGridSlotClass(info),
      ),
      dayLaneClass: 'fc-timegrid-day',
      nowIndicatorHeaderClass: 'fc-timegrid-now-indicator-arrow',
      nowIndicatorLineClass: 'fc-timegrid-now-indicator-line',
      columnEventClass: (info) => joinClassNames(
        'fc-timegrid-event',
        info.isShort && 'fc-timegrid-event-short',
      ),
    },
    multiMonth: {
      ...dayRowCommonClasses,
      viewClass: 'fc-multimonth',
      singleMonthClass: 'fc-multimonth-month',
      singleMonthHeaderClass: 'fc-multimonth-title',
      dayHeaderRowClass: 'fc-multimonth-header-row',
    },
    list: {
      viewClass: 'fc-list',
      listDayHeaderClass: 'fc-list-day',
      listDayHeaderInnerClass: (info) => (
        info.level ? 'fc-list-day-side-text' : 'fc-list-day-text'
      ),
      listItemEventClass: 'fc-list-event',
      listItemEventBeforeClass: 'fc-list-event-dot',
      listItemEventTitleClass: 'fc-list-event-title',
      listItemEventTimeClass: 'fc-list-event-time',
      noEventsClass: 'fc-list-empty',
    },
  },
} as PluginInput

const DAY_IDS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat']

function getDayClass(info: any): string {
  return info.isDisabled
    ? joinClassNames(
      'fc-day',
      'fc-day-disabled',
    )
    : joinClassNames(
      'fc-day',
      `fc-day-${DAY_IDS[info.dow]}`,
      info.isToday && 'fc-day-today',
      info.isPast && 'fc-day-past',
      info.isFuture && 'fc-day-future',
    )
}

function getSlotClass(info: any): string {
  return info.isDisabled
    ? joinClassNames(
      'fc-slot',
      'fc-slot-disabled',
    )
    : joinClassNames(
      'fc-slot',
      `fc-slot-${DAY_IDS[info.dow]}`,
      info.isToday && 'fc-slot-today',
      info.isPast && 'fc-slot-past',
      info.isFuture && 'fc-slot-future',
    )
}

function getTimeGridSlotClass(info: any): string {
  return joinClassNames(
    'fc-timegrid-slot',
    info.isMinor && 'fc-timegrid-slot-minor',
  )
}

// Karma's premium/packages/vanilla-scheduler-tests/src/lib/theme-for-tests-premium.ts
// -------------------------------------------------------------------------------------------------

const themeForTestsPremiumPlugin = {
  name: 'theme-for-tests-premium',
  optionDefaults: {
    resourceDayHeaderClass: (info) => joinClassNames(
      'fc-resource',
      getDayClass(info),
    ),
    dayHeaderClass: (info) => joinClassNames(
      info.resource && 'fc-resource',
    ),
    dayCellClass: (info) => joinClassNames(
      info.resource && 'fc-resource',
    ),
    resourceColumnResizerClass: 'fc-datagrid-col-resizer',
    resourceCellClass: 'fc-cell fc-resource',
    resourceCellInnerClass: 'fc-cell-main',
    resourceIndentClass: 'fc-resource-indent',
    resourceExpanderClass: (info) => joinClassNames(
      'fc-resource-expander',
      info.isExpanded
        ? 'fc-resource-expander-expanded'
        : 'fc-resource-expander-collapsed',
    ),
    resourceLaneClass: 'fc-timeline-lane fc-resource',
    resourceGroupHeaderClass: 'fc-resource-group',
    resourceGroupHeaderInnerClass: 'fc-resource-group-inner',
    resourceGroupLaneClass: 'fc-timeline-lane fc-resource-group',
    resourceColumnDividerClass: 'fc-datagrid-divider',
  },
  views: {
    timeline: {
      viewClass: 'fc-timeline',
      tableHeaderClass: 'fc-timeline-header', // will apply to datagrid too
      tableBodyClass: 'fc-timeline-body', // will apply to datagrid too
      rowEventClass: 'fc-timeline-event',
      moreLinkClass: 'fc-timeline-more-link',
      slotHeaderClass: 'fc-timeline-slot-label',
      slotLaneClass: 'fc-timeline-slot-lane',
      nowIndicatorHeaderClass: 'fc-timeline-now-indicator-arrow',
      nowIndicatorLineClass: 'fc-timeline-now-indicator-line',
    },
    resourceTimeline: {
      viewClass: 'fc-resource-timeline',
    },
    resourceTimeGrid: {
      viewClass: 'fc-resource-timegrid',
    },
    resourceDayGrid: {
      viewClass: 'fc-resource-daygrid',
    },
  },
} as PluginInput

// The plugin list
// -------------------------------------------------------------------------------------------------

export const DOM_SNAPSHOT_PLUGINS: PluginInput[] = [
  interactionPlugin,
  dayGridPlugin,
  timeGridPlugin,
  listPlugin,
  multiMonthPlugin,
  classicThemePlugin,
  themeForTestsPlugin,
  scrollGridPlugin,
  timelinePlugin,
  resourceTimelinePlugin,
  resourceDayGridPlugin,
  resourceTimeGridPlugin,
  themeForTestsPremiumPlugin,
]

/*
Karma's global.css. The Vitest suites' global.css has the same body rules, but puts the root's
max-width on test-part-root, which these calendars don't have. Fixtures are 1100px wide, so this caps
them at 900px, as under Karma.
*/
export const DOM_SNAPSHOT_CSS = `
.fc {
  max-width: 900px;
  margin: 20px auto;
}
`
