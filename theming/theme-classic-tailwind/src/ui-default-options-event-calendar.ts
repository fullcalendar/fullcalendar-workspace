import { CalendarOptions, joinClassNames, ViewOptions } from '@fullcalendar/react'
import { createEventCalendarOptions, EventCalendarOptionParams, EventCalendarSizeClasses } from './options-event-calendar'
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
  popoverClass: 'bg-(--fc-classic-background) text-(--fc-classic-foreground) border border-(--fc-classic-border) rounded-(--fc-classic-popover-radius) overflow-hidden [box-shadow:var(--fc-classic-popover-shadow)]',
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

/*
Classic's size and shape variables (--fc-classic-*), so an app can resize parts without forking the
theme. The vanilla theme.css declares their defaults, once, under :where(:root), so any app
declaration on :root wins. Tailwind forks don't get theme.css, so their compiled templates replace
the variables with plain utilities (see "Classic's Size Variables" in theming/PIPELINE.md).
*/
export const sizeClasses: EventCalendarSizeClasses = {
  dayHeaderFontSizeClass: 'text-(length:--fc-classic-day-header-font-size) leading-[calc(1.25/0.875)]',
  dayNumberFontSizeClass: 'text-(length:--fc-classic-day-number-font-size) leading-[calc(1.25/0.875)]',
  dayNumberSpacingClass: 'p-(--fc-classic-day-number-padding)',
  narrowDayNumberSpacingClass: 'px-1 py-0.5',
  slotHeaderFontSizeClass: 'text-(length:--fc-classic-slot-header-font-size) leading-[calc(1.25/0.875)]',
  moreLinkFontSizeClass: 'text-(length:--fc-classic-more-link-font-size) leading-[calc(1/0.75)]',
  eventFontSizeClass: 'text-(length:--fc-classic-event-font-size) leading-[calc(1/0.75)]',
  blockEventTitleFontWeightClass: 'font-(--fc-classic-block-event-title-font-weight)',
  eventRadiusClass: 'rounded-(--fc-classic-event-radius)',
  eventRadiusStartClass: 'rounded-s-(--fc-classic-event-radius)',
  eventRadiusEndClass: 'rounded-e-(--fc-classic-event-radius)',
  eventRadiusTopClass: 'rounded-t-(--fc-classic-event-radius)',
  eventRadiusBottomClass: 'rounded-b-(--fc-classic-event-radius)',
  eventMarginInlineClass: 'mx-(--fc-classic-event-margin-inline)',
  eventMarginStartClass: 'ms-(--fc-classic-event-margin-inline)',
  eventMarginEndClass: 'me-(--fc-classic-event-margin-inline)',
  eventMarginBottomClass: 'mb-(--fc-classic-event-margin-bottom)',
  rowEventInnerSpacingClass: 'py-(--fc-classic-event-padding) gap-0.5',
  rowEventTimeTitleSpacingClass: 'px-(--fc-classic-event-padding)',
  nowLineTopClass: 'border-t-(length:--fc-classic-now-line-width)',
  nowLineStartClass: 'border-s-(length:--fc-classic-now-line-width)',
}

const baseEventCalendarOptions = createEventCalendarOptions(params, sizeClasses)

export const defaultUiEventCalendarOptions: {
  optionDefaults: CalendarOptions
  views?: { [viewName: string]: ViewOptions }
} = {
  optionDefaults: {
    ...baseEventCalendarOptions.optionDefaults,

    className: 'gap-(--fc-classic-toolbar-view-gap)',
    viewClass: (info) => {
      const hasBorderTop = info.options.headerToolbar || !info.borderlessTop
      const hasBorderBottom = info.options.footerToolbar || !info.borderlessBottom
      const hasBorderX = !info.borderlessX
      return joinClassNames(
        'bg-(--fc-classic-background) text-(--fc-classic-foreground) border-(--fc-classic-border)',
        hasBorderTop && 'border-t',
        hasBorderBottom && 'border-b',
        hasBorderX && 'border-x',
        (hasBorderTop && hasBorderX) && 'rounded-t-(--fc-classic-view-radius)',
        (hasBorderBottom && hasBorderX) && 'rounded-b-(--fc-classic-view-radius)',
      )
    },

    /* Toolbar
    --------------------------------------------------------------------------------------------- */

    toolbarLayout: 'wrap',

    toolbarClass: (info) => joinClassNames(
      info.layout !== 'none' && 'gap-(--fc-classic-toolbar-gap)',
      info.borderlessX
        ? 'p-(--fc-classic-toolbar-borderless-padding)'
        : 'p-(--fc-classic-toolbar-padding)',
    ),
    toolbarSectionClass: (info) => info.layout !== 'none' && 'gap-(--fc-classic-toolbar-gap)',
    toolbarTitleClass: joinClassNames(
      'text-(length:--fc-classic-toolbar-title-font-size) leading-[calc(2/1.5)]',
      'font-(--fc-classic-toolbar-title-font-weight)',
    ),

    buttonGroupClass: 'flex flex-row items-center',
    buttonClass: (info) => joinClassNames(
      'border-x flex flex-row items-center whitespace-nowrap',
      'focus-visible:outline-3 outline-(--fc-classic-button-outline)',
      'print:bg-white',
      'text-(length:--fc-classic-button-font-size) leading-[calc(1.25/0.875)]',
      'text-(--fc-classic-button-foreground) print:text-black',
      info.isIconOnly
        ? 'p-(--fc-classic-icon-button-padding)'
        : 'p-(--fc-classic-button-padding)',
      info.buttonGroup
        ? 'first:rounded-s-(--fc-classic-button-radius) last:rounded-e-(--fc-classic-button-radius)'
        : 'rounded-(--fc-classic-button-radius)',
      info.isSelected
        ? 'border-(--fc-classic-button-strong-border) bg-(--fc-classic-button-strong)'
        : 'border-(--fc-classic-button-border) hover:border-(--fc-classic-button-strong-border) active:border-(--fc-classic-button-strong-border) print:border-(--fc-classic-button-strong-border) bg-(--fc-classic-button) hover:bg-(--fc-classic-button-strong) active:bg-(--fc-classic-button-strong)',
      info.isDisabled
        && 'opacity-(--fc-classic-button-disabled-opacity) pointer-events-none', // bypass hover styles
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
