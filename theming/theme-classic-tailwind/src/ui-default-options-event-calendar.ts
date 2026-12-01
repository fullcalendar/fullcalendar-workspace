import { CalendarOptions, joinClassNames, ViewOptions } from '@fullcalendar/react'
import { createEventCalendarOptions, EventCalendarOptionParams } from './options-event-calendar'
import * as svgs from './ui-default-svgs'

// neutral buttons
const strongSolidPressableClass = '[background:linear-gradient(var(--fc-classic-strong),var(--fc-classic-strong))_var(--fc-classic-background)]'
const mutedHoverClass = 'hover:bg-(--fc-classic-muted)'
const mutedHoverPressableClass = `${mutedHoverClass} focus-visible:bg-(--fc-classic-muted) active:bg-(--fc-classic-strong)`
const faintHoverClass = 'hover:bg-(--fc-classic-faint)'
const faintHoverPressableClass = `${faintHoverClass} focus-visible:bg-(--fc-classic-faint) active:bg-(--fc-classic-muted)`

const buttonIconClass = 'size-5'

export const params: EventCalendarOptionParams = {
  // outline
  outlineWidthClass: 'outline-2',
  outlineWidthFocusClass: 'focus-visible:outline-2',
  outlineOffsetClass: 'outline-offset-2',
  outlineInsetClass: '-outline-offset-2',
  primaryOutlineColorClass: 'outline-(--fc-classic-primary)',

  // neutral backgrounds
  bgClass: 'bg-(--fc-classic-background)',
  bgRingColorClass: 'ring-(--fc-classic-background)',
  mutedBgClass: 'bg-(--fc-classic-muted)',
  mutedSolidBgClass: '[background:linear-gradient(var(--fc-classic-muted),var(--fc-classic-muted))_var(--fc-classic-background)]',
  faintBgClass: 'bg-(--fc-classic-faint)',

  // neutral foregrounds
  fgClass: 'text-(--fc-classic-foreground)',
  mutedFgClass: 'text-(--fc-classic-muted-foreground)',
  faintFgClass: 'text-(--fc-classic-faint-foreground)',

  // neutral borders
  borderColorClass: 'border-(--fc-classic-border)',
  strongBorderColorClass: 'border-(--fc-classic-strong-border)',
  primaryBorderColorClass: 'border-(--fc-classic-primary)',

  // neutral buttons
  strongSolidPressableClass,
  mutedHoverClass,
  mutedHoverPressableClass,
  faintHoverClass,
  faintHoverPressableClass,

  // popover
  popoverClass: 'bg-(--fc-classic-background) text-(--fc-classic-foreground) border border-(--fc-classic-border) shadow-md',
  popoverHeaderClass: 'border-b border-(--fc-classic-border) bg-(--fc-classic-muted)',

  // event content
  eventColor: 'var(--fc-classic-event)',
  eventContrastColor: 'var(--fc-classic-event-contrast)',
  bgEventColor: 'var(--fc-classic-background-event)',
  bgEventBgClass: 'not-print:bg-[color-mix(in_oklab,var(--fc-event-color)_var(--fc-classic-background-event-opacity),transparent)] print:border-1 print:border-(--fc-event-color)',
  bgEventFgOpacityClass: 'opacity-(--fc-classic-background-event-foreground-opacity)',
  smallDotBorderClass: 'border-[calc(var(--fc-classic-small-dot-width)/2)]',
  largeDotBorderClass: 'border-[calc(var(--fc-classic-large-dot-width)/2)]',

  // misc content
  highlightClass: 'bg-(--fc-classic-highlight)',
  todayBgNotPrintClass: 'not-print:bg-(--fc-classic-today)',
  nowBorderColorClass: 'border-(--fc-classic-now)',
  nowBorderStartColorClass: 'border-s-(--fc-classic-now)',
  nowBorderTopColorClass: 'border-t-(--fc-classic-now)',
}

const baseEventCalendarOptions = createEventCalendarOptions(params)

export const defaultUiEventCalendarOptions: {
  optionDefaults: CalendarOptions
  views?: { [viewName: string]: ViewOptions }
} = {
  optionDefaults: {
    ...baseEventCalendarOptions.optionDefaults,

    className: 'gap-5',
    viewClass: (info) => {
      const hasBorderTop = info.options.headerToolbar || !info.borderlessTop
      const hasBorderBottom = info.options.footerToolbar || !info.borderlessBottom
      const hasBorderX = !info.borderlessX
      return joinClassNames(
        'bg-(--fc-classic-background) text-(--fc-classic-foreground) border-(--fc-classic-border)',
        hasBorderTop && 'border-t',
        hasBorderBottom && 'border-b',
        hasBorderX && 'border-x',
      )
    },

    /* Toolbar
    --------------------------------------------------------------------------------------------- */

    toolbarLayout: 'wrap',

    toolbarClass: (info) => joinClassNames(
      info.layout !== 'none' && 'gap-3',
      info.borderlessX && 'px-3',
    ),
    toolbarSectionClass: (info) => info.layout !== 'none' && 'gap-3',
    toolbarTitleClass: 'text-2xl font-bold',

    buttonGroupClass: 'flex flex-row items-center',
    buttonClass: (info) => joinClassNames(
      'py-2 border-x flex flex-row items-center',
      'focus-visible:outline-3 outline-(--fc-classic-button-outline)',
      'print:bg-white',
      'text-sm text-(--fc-classic-button-foreground) print:text-black',
      info.isIconOnly ? 'px-2.5' : 'px-3',
      info.buttonGroup
        ? 'first:rounded-s-[4px] last:rounded-e-[4px]'
        : 'rounded-[4px]',
      info.isSelected
        ? 'border-(--fc-classic-button-strong-border) bg-(--fc-classic-button-strong)'
        : 'border-(--fc-classic-button-border) hover:border-(--fc-classic-button-strong-border) active:border-(--fc-classic-button-strong-border) print:border-(--fc-classic-button-strong-border) bg-(--fc-classic-button) hover:bg-(--fc-classic-button-strong) active:bg-(--fc-classic-button-strong)',
      info.isDisabled
        && 'opacity-65 pointer-events-none', // bypass hover styles
    ),

    buttons: {
      prev: {
        iconContent: () => svgs.chevronLeft(`${buttonIconClass} [[dir=rtl]_&]:rotate-180`),
      },
      next: {
        iconContent: () => svgs.chevronLeft(`${buttonIconClass} rotate-180 [[dir=rtl]_&]:rotate-0`),
      },
      prevYear: {
        iconContent: () => svgs.chevronsLeft(`${buttonIconClass} [[dir=rtl]_&]:rotate-180`),
      },
      nextYear: {
        iconContent: () => svgs.chevronsLeft(`${buttonIconClass} rotate-180 [[dir=rtl]_&]:rotate-0`),
      },
    },

    /* Popover
    --------------------------------------------------------------------------------------------- */

    popoverCloseContent: () => svgs.x('size-5 text-sm not-group-hover:opacity-65'),
  },
  views: baseEventCalendarOptions.views,
}
