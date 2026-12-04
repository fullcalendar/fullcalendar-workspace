import { CalendarOptions, DayCellInfo, joinClassNames, ViewOptions } from '@fullcalendar/react'

// ambient types (tsc strips during build because of {})
import {} from '@fullcalendar/react/daygrid'
import {} from '@fullcalendar/react/timegrid'
import {} from '@fullcalendar/react/list'
import {} from '@fullcalendar/react/multimonth'
import {} from '@fullcalendar/react/interaction'

export interface EventCalendarOptionParams {
  // outline
  outlineWidthClass: string
  outlineWidthFocusClass: string
  outlineOffsetClass: string
  outlineInsetClass: string
  primaryOutlineColorClass: string

  // neutral backgrounds
  bgClass: string
  bgRingColorClass: string
  mutedBgClass: string
  faintBgClass: string

  // neutral foregrounds
  fgClass: string
  faintFgClass: string
  mutedFgClass: string
  mutedFgBorderColorClass: string

  // neutral borders
  borderColorClass: string
  strongBorderColorClass: string

  // neutral buttons
  strongSolidPressableClass: string
  mutedPressableClass: string
  mutedHoverClass: string
  mutedHoverPressableClass: string

  // popover
  popoverClass: string
  popoverHeaderClass: string

  // primary
  primaryClass: string
  primaryBorderColorClass: string
  primaryPressableClass: string

  // event content
  eventColor: string
  eventContrastColor: string
  eventFaintBgClass: string
  eventFaintPressableClass: string
  eventMutedBgClass: string
  eventMutedPressableClass: string
  bgEventColor: string
  bgEventBgClass: string

  // misc content
  highlightClass: string
  nowBorderColorClass: string
}

// usually 11px font / 12px line-height
export const xxsTextClass = 'text-[0.6875rem]/[1.090909]'

export function createEventCalendarOptions(params: EventCalendarOptionParams): {
  optionDefaults: CalendarOptions
  views?: { [viewName: string]: ViewOptions }
} {

  /* Common
  ----------------------------------------------------------------------------------------------- */

  // transparent resizer for mouse
  const blockPointerResizerClass = 'absolute hidden group-hover:block'
  const rowPointerResizerClass = `${blockPointerResizerClass} inset-y-0 w-2`
  const columnPointerResizerClass = `${blockPointerResizerClass} inset-x-0 h-2`

  // circle resizer for touch
  const blockTouchResizerClass = `absolute size-2 border border-(--fc-event-color) rounded-full ${params.bgClass}`
  const rowTouchResizerClass = `${blockTouchResizerClass} top-1/2 -mt-1`
  const columnTouchResizerClass = `${blockTouchResizerClass} left-1/2 -ml-1`

  const tallDayCellBottomClass = 'min-h-4'
  const getShortDayCellBottomClass = (info: DayCellInfo) => joinClassNames(
    !info.isNarrow && 'min-h-px'
  )

  const getSlotClass = (info: { isMinor: boolean }) => joinClassNames(
    `border ${params.borderColorClass}`,
    info.isMinor && 'border-dotted',
  )

  const dayRowCommonClasses: CalendarOptions = {

    /* Day Row > List-Item Event
    --------------------------------------------------------------------------------------------- */

    listItemEventClass: (info) => joinClassNames(
      'mb-px p-px rounded-sm',
      info.isNarrow ? 'mx-px' : 'mx-0.5',
      info.isSelected
        ? params.mutedBgClass
        : info.isInteractive
          ? params.mutedHoverPressableClass
          : params.mutedHoverClass,
    ),

    listItemEventBeforeClass: (info) => joinClassNames(
      'border-4 border-(--fc-event-color) rounded-full', // 8px diameter
      info.isNarrow ? 'ms-0.5' : 'ms-1',
    ),

    listItemEventInnerClass: (info) => (
      info.isNarrow
        ? `py-px ${xxsTextClass}`
        : 'py-0.5 text-xs'
    ),

    listItemEventTimeClass: (info) => joinClassNames(
      info.isNarrow ? 'ps-0.5' : 'ps-1',
      'whitespace-nowrap overflow-hidden shrink-1', // shrinks second
    ),

    listItemEventTitleClass: (info) => joinClassNames(
      info.isNarrow ? 'px-0.5' : 'px-1',
      'font-bold whitespace-nowrap overflow-hidden shrink-100', // shrinks first
    ),

    /* Day Row > Row Event
    --------------------------------------------------------------------------------------------- */

    rowEventClass: (info) => joinClassNames(info.isEnd && (info.isNarrow ? 'me-px' : 'me-0.5')),
    rowEventInnerClass: (info) => info.isNarrow ? 'py-px' : 'py-0.5',

    /* Day Row > More-Link
    --------------------------------------------------------------------------------------------- */

    rowMoreLinkClass: (info) => joinClassNames(
      'mb-px border rounded-sm',
      info.isNarrow
        ? `mx-px ${params.primaryBorderColorClass}`
        : 'mx-0.5 border-transparent self-start',
      params.mutedHoverPressableClass,
    ),

    rowMoreLinkInnerClass: (info) => (
      info.isNarrow
        ? `px-0.5 py-px ${xxsTextClass}`
        : 'px-1 py-0.5 text-xs'
    ),
  }

  return {
    optionDefaults: {

      /* Abstract Event
      ------------------------------------------------------------------------------------------- */

      eventShortHeight: 50,
      eventColor: params.eventColor,
      eventContrastColor: params.eventContrastColor,

      eventClass: (info) => joinClassNames(
        info.isSelected
          ? joinClassNames(
              params.outlineWidthClass,
              info.isDragging && 'shadow-lg',
            )
          : params.outlineWidthFocusClass,
        params.primaryOutlineColorClass,
      ),

      /* Background Event
      ------------------------------------------------------------------------------------------- */

      backgroundEventColor: params.bgEventColor,
      backgroundEventClass: params.bgEventBgClass,

      backgroundEventTitleClass: (info) => joinClassNames(
        'opacity-50 italic',
        info.isNarrow
          ? `p-1 ${xxsTextClass}`
          : 'p-2 text-xs',
      ),

      /* List-Item Event
      ------------------------------------------------------------------------------------------- */

      listItemEventClass: 'items-center',
      listItemEventInnerClass: `${params.fgClass} flex flex-row items-center`,

      /* Block Event
      ------------------------------------------------------------------------------------------- */

      blockEventClass: (info) => joinClassNames(
        'group relative border-(--fc-event-color) print:bg-white',
        info.isInteractive
          ? params.eventMutedPressableClass
          : params.eventMutedBgClass,
        (info.isDragging && !info.isSelected) && 'opacity-75',
        params.outlineOffsetClass,
      ),

      blockEventTimeClass: (info) => joinClassNames(
        'whitespace-nowrap overflow-hidden',
        info.isShort ? 'order-1 shrink-100' : 'shrink-1', // one line: second, shrinks first. Otherwise shrinks second
      ),
      blockEventTitleClass: (info) => joinClassNames(
        'whitespace-nowrap overflow-hidden',
        info.isShort ? 'shrink-1' : 'shrink-100', // one line: first, shrinks second. Otherwise shrinks first
      ),

      /* Row Event
      ------------------------------------------------------------------------------------------- */

      rowEventClass: (info) => joinClassNames(
        /*
        items-center -- for valigning title and <> arrows
        */
        'mb-px not-print:py-px print:border-y items-center',
        info.isStart && 'border-s-6 rounded-s-sm',
        info.isEnd && 'not-print:pe-px print:border-e rounded-e-sm',
      ),

      rowEventBeforeClass: (info) => joinClassNames(
        info.isStartResizable ? joinClassNames(
          info.isSelected ? rowTouchResizerClass : rowPointerResizerClass,
          '-start-2', // more than 1 to overcome start-border
        ) : (!info.isStart && !info.isNarrow) && joinClassNames(
          // continuation arrow
          `ms-1 size-2 border-t-1 border-s-1 ${params.mutedFgBorderColorClass}`,
          '-rotate-45 [[dir=rtl]_&]:rotate-45',
        )
      ),

      rowEventAfterClass: (info) => joinClassNames(
        info.isEndResizable ? joinClassNames(
          info.isSelected ? rowTouchResizerClass : rowPointerResizerClass,
          '-end-1',
        ) : (!info.isEnd && !info.isNarrow) && joinClassNames(
          // continuation arrow
          `me-1 size-2 border-t-1 border-e-1 ${params.mutedFgBorderColorClass}`,
          'rotate-45 [[dir=rtl]_&]:-rotate-45',
        )
      ),

      rowEventInnerClass: (info) => joinClassNames(
        'flex flex-row items-center',
        info.isNarrow ? xxsTextClass : 'text-xs',
      ),

      rowEventTimeClass: (info) => joinClassNames(
        'font-medium',
        info.isNarrow ? 'ps-0.5' : 'ps-1',
      ),

      rowEventTitleClass: (info) => (
        info.isNarrow ? 'px-0.5' : 'px-1'
      ),

      /* Column Event
      ------------------------------------------------------------------------------------------- */

      columnEventClass: (info) => joinClassNames(
        'border-s-6 not-print:pe-px print:border-e',
        info.isStart && 'not-print:pt-px print:border-t rounded-t-sm',
        info.isEnd && 'mb-px not-print:pb-px print:border-b rounded-b-sm',
        `ring ${params.bgRingColorClass}`,
      ),

      columnEventBeforeClass: (info) => joinClassNames(
        info.isStartResizable && joinClassNames(
          info.isSelected ? columnTouchResizerClass : columnPointerResizerClass,
          '-top-1',
        )
      ),

      columnEventAfterClass: (info) => joinClassNames(
        info.isEndResizable && joinClassNames(
          info.isSelected ? columnTouchResizerClass : columnPointerResizerClass,
          '-bottom-1',
        )
      ),

      columnEventInnerClass: (info) => joinClassNames(
        'flex',
        info.isShort
          ? 'flex-row items-center p-1 gap-1' // one line
          : joinClassNames( // two lines
              'flex-col',
              info.isNarrow ? 'px-0.5' : 'px-1',
            )
      ),

      columnEventTimeClass: (info) => joinClassNames(
        !info.isShort && (info.isNarrow ? 'pt-0.5' : 'pt-1'),
        xxsTextClass,
      ),

      columnEventTitleClass: (info) => joinClassNames(
        !info.isShort && (info.isNarrow ? 'py-0.5' : 'py-1'),
        (info.isShort || info.isNarrow) ? xxsTextClass : 'text-xs',
      ),

      /* More-Link
      ------------------------------------------------------------------------------------------- */

      moreLinkClass: joinClassNames(
        params.outlineWidthFocusClass,
        params.primaryOutlineColorClass,
      ),
      moreLinkInnerClass: 'whitespace-nowrap overflow-hidden',

      columnMoreLinkClass: joinClassNames(
        'mb-px border border-transparent print:border-black rounded-sm',
        `${params.strongSolidPressableClass} print:bg-white`,
        `ring ${params.bgRingColorClass}`,
        params.outlineOffsetClass, // just like block events
      ),
      columnMoreLinkInnerClass: (info) => (
        info.isNarrow
          ? `p-0.5 ${xxsTextClass}`
          : 'p-1 text-xs'
      ),

      /* Day Header
      ------------------------------------------------------------------------------------------- */
      // dayHeaderContent in slots.tsx...

      dayHeaderAlign: (info) => info.isNarrow ? 'center' : 'start',

      dayHeaderClass: (info) => joinClassNames(
        'justify-center', // v-align
        info.isToday && !info.level && 'relative', // contain wide top-border
        info.isDisabled && params.faintBgClass,
        info.inPopover
          ? params.popoverHeaderClass
          : joinClassNames(
              info.isMajor ? `border ${params.strongBorderColorClass}` :
                !info.isNarrow && `border ${params.borderColorClass}`,
            ),
      ),

      dayHeaderInnerClass: (info) => joinClassNames(
        info.isToday && info.level && 'relative', // contain narrow top-border
        'p-2 flex flex-col',
        info.hasNavLink && joinClassNames(
          params.mutedHoverPressableClass,
          params.outlineInsetClass, // move inside
        )
      ),

      /* Day Cell
      ------------------------------------------------------------------------------------------- */

      dayCellClass: (info) => joinClassNames(
        'border',
        info.isMajor ? params.strongBorderColorClass : params.borderColorClass,
        /*
        don't display bg-color for other-month/disabled cells when businessHours is doing the same
        */
        ((info.isOther || info.isDisabled) && !info.options.businessHours) && params.faintBgClass,
      ),

      dayCellTopClass: (info) => joinClassNames(
        info.isNarrow ? 'min-h-px' : 'min-h-0.5',
        'flex flex-row',
        /*
        when businessHours owns the cell bg-color, use faint-text to denote other-month/disabled
        */
        ((info.isOther || info.isDisabled) && info.options.businessHours) && params.faintFgClass,
      ),

      dayCellTopInnerClass: (info) => joinClassNames(
        'flex flex-row items-center justify-center whitespace-nowrap',
        info.isNarrow
          ? `my-px h-5 ${xxsTextClass}`
          : 'my-1 h-6 text-sm',
        info.isToday
          ? joinClassNames(
              'rounded-full',
              info.isNarrow ? 'ms-px' : 'ms-1',
              info.text === info.dayNumberText
                ? (info.isNarrow ? 'w-5' : 'w-6') // circle
                : (info.isNarrow ? 'px-1' : 'px-2'), // pill
              info.hasNavLink
                ? joinClassNames(params.primaryPressableClass, params.outlineOffsetClass)
                : params.primaryClass,
            )
          : joinClassNames( // ghost-button
              'rounded-e-sm',
              info.isNarrow ? 'px-1' : 'px-2',
              info.hasNavLink && params.mutedHoverPressableClass,
            ),
        info.monthText && 'font-bold',
      ),

      dayCellInnerClass: (info) => joinClassNames(info.inPopover && 'p-2'),

      /* Popover
      ------------------------------------------------------------------------------------------- */

      popoverFormat: { day: 'numeric', weekday: 'long' },

      popoverClass: `${params.popoverClass} min-w-55`,

      popoverCloseClass: joinClassNames(
        'group absolute top-1 end-1 p-1 rounded-sm',
        params.mutedHoverPressableClass,
        params.outlineWidthFocusClass,
        params.primaryOutlineColorClass,
      ),

      /* Lane
      ------------------------------------------------------------------------------------------- */

      dayLaneClass: (info) => joinClassNames(
        'border',
        info.isMajor ? params.strongBorderColorClass : params.borderColorClass,
        info.isDisabled && params.faintBgClass,
      ),
      dayLaneInnerClass: (info) => (
        info.isStack
          ? 'm-1' // simple print-view
          : info.isNarrow ? 'mx-px' : 'ms-0.5 me-[2.5%]'
      ),

      slotLaneClass: getSlotClass,

      /* List Day
      ------------------------------------------------------------------------------------------- */

      listDayClass: (info) => joinClassNames(
        !info.isLast && `border-b ${params.borderColorClass}`,
        'flex flex-row items-start',
      ),

      listDayHeaderClass: (info) => joinClassNames(
        'shrink-0 w-1/4 max-w-40 p-3 flex flex-col items-start',
        info.isToday && `border-s-4 ${params.primaryBorderColorClass}`,
      ),
      listDayHeaderInnerClass: (info) => joinClassNames(
        'my-0.5',
        !info.level
          ? joinClassNames('text-lg', info.isToday && 'font-bold')
          : 'text-xs',
        info.hasNavLink && 'hover:underline',
      ),

      listDayBodyClass: 'grow min-w-0 p-4 gap-4',

      /* Single Month (in Multi-Month)
      ------------------------------------------------------------------------------------------- */

      singleMonthClass: (info) => joinClassNames(
        info.multiMonthColumns > 1 && 'm-4',
        (info.multiMonthColumns === 1 && !info.isLast) &&
          `${params.borderColorClass} border-b`,
      ),

      singleMonthHeaderClass: (info) => joinClassNames(
        info.multiMonthColumns > 1
          ? 'pb-4'
          : `py-2 border-b ${params.borderColorClass} ${params.bgClass}`,
        'items-center', // h-align
      ),

      singleMonthHeaderInnerClass: (info) => joinClassNames(
        'px-1 rounded-sm font-bold',
        info.hasNavLink && params.mutedHoverPressableClass,
        info.isNarrow ? 'text-base' : 'text-lg',
      ),

      /* Misc Table
      ------------------------------------------------------------------------------------------- */

      tableHeaderClass: params.bgClass,
      fillerClass: `border ${params.borderColorClass} opacity-50`,

      dayNarrowWidth: 100,
      dayHeaderRowClass: `border ${params.borderColorClass}`,
      dayRowClass: `border ${params.borderColorClass}`,

      slotHeaderRowClass: `border ${params.borderColorClass}`,
      slotHeaderClass: getSlotClass,

      /* Misc Content
      ------------------------------------------------------------------------------------------- */

      navLinkClass: joinClassNames(
        params.outlineWidthFocusClass,
        params.primaryOutlineColorClass,
      ),

      inlineWeekNumberClass: (info) => joinClassNames(
        'absolute end-0 whitespace-nowrap rounded-s-sm',
        info.isNarrow
          ? `top-0.5 my-px p-0.5 ${xxsTextClass}`
          : 'top-1 p-1 text-xs',
        info.hasNavLink
          ? params.mutedPressableClass
          : params.mutedBgClass,
      ),

      nonBusinessHoursClass: params.faintBgClass,
      highlightClass: params.highlightClass,

      nowIndicatorLineClass: `-m-px border-1 ${params.nowBorderColorClass}`,
      nowIndicatorDotClass: joinClassNames(
        `-m-[6px] border-6 ${params.nowBorderColorClass} size-0 rounded-full`,
        `ring-2 ${params.bgRingColorClass}`,
      ),
    },
    views: {

      /* View-Specific
      ------------------------------------------------------------------------------------------- */

      dayGrid: {
        ...dayRowCommonClasses,
        dayHeaderDividerClass: `border-b ${params.borderColorClass}`,
        dayCellBottomClass: getShortDayCellBottomClass,

        // day-numbers are on start-side, so move bg-event titles to end-side
        backgroundEventInnerClass: 'flex flex-row justify-end',
      },
      dayGridMonth: {
        // core normally display short for month (like "Mon") but long (like "Monday") looks good in Forma
        dayHeaderFormat: { weekday: 'long' },
      },
      multiMonth: {
        ...dayRowCommonClasses,
        dayHeaderInnerClass: (info) => joinClassNames(info.isNarrow && params.mutedFgClass),
        dayHeaderDividerClass: (info) => joinClassNames(
          info.multiMonthColumns === 1 &&
            `border-b ${params.borderColorClass}`,
        ),
        tableBodyClass: (info) => joinClassNames(
          info.multiMonthColumns > 1 &&
            `border ${params.borderColorClass} rounded-sm overflow-hidden`,
        ),
        dayCellBottomClass: getShortDayCellBottomClass,
      },
      timeGrid: {
        ...dayRowCommonClasses,
        dayHeaderDividerClass: `border-b ${params.borderColorClass}`,
        dayCellBottomClass: tallDayCellBottomClass,
        dayHeaderAlign: 'start', // overrides general option

        /* TimeGrid > Week Number Header
        ----------------------------------------------------------------------------------------- */

        weekNumberHeaderClass: 'items-end justify-end', // v-align, h-align
        weekNumberHeaderInnerClass: (info) => joinClassNames(
          'm-1 p-1 rounded-sm text-xs',
          info.hasNavLink && params.mutedHoverPressableClass,
        ),

        /* TimeGrid > All-Day Header
        ----------------------------------------------------------------------------------------- */

        allDayHeaderClass: 'items-center justify-end', // v-align, h-align
        // one slot tall when empty: the same vertical margin and text size as
        // slotHeaderInnerClass, which sets a slot's height, so change the two together. A row
        // with one all-day event is 9px taller (6px when narrow)
        allDayHeaderInnerClass: (info) => joinClassNames(
          'm-2 text-end',
          info.isNarrow ? xxsTextClass : 'text-xs',
        ),

        allDayDividerClass: `border-b ${params.borderColorClass}`,

        /* TimeGrid > Slot Header
        ----------------------------------------------------------------------------------------- */

        slotHeaderClass: 'justify-end', // h-align
        slotHeaderInnerClass: (info) => joinClassNames(
          'm-2',
          info.isNarrow ? xxsTextClass : 'text-xs',
        ),

        slotHeaderDividerClass: `border-e ${params.borderColorClass}`,
      },
      list: {

        /* List-View > List-Item Event
        ----------------------------------------------------------------------------------------- */

        listItemEventClass: (info) => joinClassNames(
          'group border-s-6 border-(--fc-event-color) p-3 rounded-sm',
          info.isInteractive
            ? params.eventFaintPressableClass
            : params.eventFaintBgClass,
        ),

        listItemEventInnerClass: 'gap-2 text-sm',

        listItemEventTimeClass: 'shrink-0 w-1/2 max-w-40 whitespace-nowrap overflow-hidden text-ellipsis',

        listItemEventTitleClass: (info) => joinClassNames(
          'grow min-w-0 whitespace-nowrap overflow-hidden font-semibold',
          info.event.url && 'group-hover:underline',
        ),

        /* No-Events Screen
        ----------------------------------------------------------------------------------------- */

        noEventsClass: 'grow flex flex-col items-center justify-center',
        noEventsInnerClass: 'py-15',
      },
    },
  }
}
