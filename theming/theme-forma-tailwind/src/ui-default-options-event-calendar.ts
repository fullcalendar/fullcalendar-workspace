import { CalendarOptions, joinClassNames, ViewOptions } from '@fullcalendar/react'
import { createEventCalendarOptions, EventCalendarOptionParams } from './options-event-calendar'
import * as svgs from './ui-default-svgs'

// outline
const outlineWidthClass = 'outline-2'
const outlineWidthFocusClass = 'focus-visible:outline-2'
const outlineOffsetClass = 'outline-offset-2'
const outlineInsetClass = '-outline-offset-2'
const primaryOutlineColorClass = 'outline-(--fc-forma-primary)'
const primaryOutlineFocusClass = `${outlineWidthFocusClass} ${primaryOutlineColorClass}`

// neutral buttons
const strongSolidPressableClass = joinClassNames(
  '[background:linear-gradient(var(--fc-forma-strong),var(--fc-forma-strong))_var(--fc-forma-background)]',
  'hover:[background:linear-gradient(var(--fc-forma-stronger),var(--fc-forma-stronger))_var(--fc-forma-background)]',
  'active:[background:linear-gradient(var(--fc-forma-strongest),var(--fc-forma-strongest))_var(--fc-forma-background)]',
)
const mutedPressableClass = `bg-(--fc-forma-muted) hover:bg-(--fc-forma-strong) active:bg-(--fc-forma-stronger) ${primaryOutlineFocusClass}`
const mutedHoverClass = 'hover:bg-(--fc-forma-muted)'
const mutedHoverPressableClass = `${mutedHoverClass} focus-visible:bg-(--fc-forma-muted) active:bg-(--fc-forma-strong)`
const mutedHoverButtonClass = `${mutedHoverPressableClass} border border-transparent ${primaryOutlineFocusClass}`

// controls
const unselectedPressableClass = `${mutedHoverPressableClass}`
const unselectedButtonClass = `${unselectedPressableClass} border border-transparent ${primaryOutlineFocusClass}`
const selectedButtonClass = `bg-(--fc-forma-muted) border border-(--fc-forma-strong-border) ${primaryOutlineFocusClass} -outline-offset-1`

// primary
const primaryClass = 'bg-(--fc-forma-primary) text-(--fc-forma-primary-foreground)'
const primaryPressableClass = `${primaryClass} hover:bg-(--fc-forma-primary-over) focus-visible:bg-(--fc-forma-primary-over) active:bg-(--fc-forma-primary-down)`
const primaryButtonClass = `${primaryPressableClass} border border-transparent ${primaryOutlineFocusClass} ${outlineOffsetClass}`

// secondary *toolbar button*
const secondaryButtonClass = `${mutedHoverPressableClass} border border-(--fc-forma-border) hover:border-(--fc-forma-strong-border) ${primaryOutlineFocusClass}`
const secondaryButtonIconClass = 'size-5'

// event content
const eventMutedBgClass = 'bg-[color-mix(in_oklab,var(--fc-event-color)_30%,var(--fc-forma-background))]'
const eventMutedPressableClass = joinClassNames(
  eventMutedBgClass,
  'hover:bg-[color-mix(in_oklab,var(--fc-event-color)_35%,var(--fc-forma-background))]',
  'active:bg-[color-mix(in_oklab,var(--fc-event-color)_40%,var(--fc-forma-background))]',
)
const eventFaintBgClass = 'bg-[color-mix(in_oklab,var(--fc-event-color)_20%,var(--fc-forma-background))]'
const eventFaintPressableClass = joinClassNames(
  eventFaintBgClass,
  'hover:bg-[color-mix(in_oklab,var(--fc-event-color)_25%,var(--fc-forma-background))]',
  'active:bg-[color-mix(in_oklab,var(--fc-event-color)_30%,var(--fc-forma-background))]',
)

// interactive neutral foregrounds
export const mutedFgPressableGroupClass = `text-(--fc-forma-muted-foreground) group-hover:text-(--fc-forma-primary) group-focus-visible:text-(--fc-forma-primary)`

export const params: EventCalendarOptionParams = {
  // outline
  outlineWidthClass,
  outlineWidthFocusClass,
  outlineOffsetClass,
  outlineInsetClass,
  primaryOutlineColorClass,

  // neutral backgrounds
  bgClass: 'bg-(--fc-forma-background)',
  bgRingColorClass: 'ring-(--fc-forma-background)',
  mutedBgClass: 'bg-(--fc-forma-muted)',
  faintBgClass: 'bg-(--fc-forma-faint)',

  // neutral foregrounds
  fgClass: 'text-(--fc-forma-foreground)',
  faintFgClass: 'text-(--fc-forma-faint-foreground)',
  mutedFgClass: 'text-(--fc-forma-muted-foreground)',
  mutedFgBorderColorClass: 'border-(--fc-forma-muted-foreground)',

  // neutral borders
  borderColorClass: 'border-(--fc-forma-border)',
  strongBorderColorClass: 'border-(--fc-forma-strong-border)',

  // neutral buttons
  strongSolidPressableClass,
  mutedPressableClass,
  mutedHoverClass,
  mutedHoverPressableClass,

  // popover
  popoverClass: 'border border-(--fc-forma-border) bg-(--fc-forma-background) text-(--fc-forma-foreground) shadow-md',
  popoverHeaderClass: `border-b border-(--fc-forma-border) bg-(--fc-forma-faint)`,

  // primary
  primaryClass,
  primaryBorderColorClass: 'border-(--fc-forma-primary)',
  primaryPressableClass,

  // event content
  eventColor: 'var(--fc-forma-event)',
  eventContrastColor: 'var(--fc-forma-event-contrast)',
  eventFaintBgClass,
  eventFaintPressableClass,
  eventMutedBgClass,
  eventMutedPressableClass,
  bgEventColor: 'var(--fc-forma-background-event)',
  bgEventBgClass: 'not-print:bg-[color-mix(in_oklab,var(--fc-event-color)_15%,transparent)] print:border-1 print:border-(--fc-event-color)',

  // misc content
  highlightClass: 'bg-(--fc-forma-highlight)',
  nowBorderColorClass: 'border-(--fc-forma-primary)', // same as primary
}

const baseEventCalendarOptions = createEventCalendarOptions(params)

export const defaultUiEventCalendarOptions: {
  optionDefaults: CalendarOptions
  views?: { [viewName: string]: ViewOptions }
} = {
  optionDefaults: {
    ...baseEventCalendarOptions.optionDefaults,

    className: (info) => joinClassNames(
      'text-(--fc-forma-foreground)',
      !(info.borderlessTop || info.borderlessBottom || info.borderlessX) && 'rounded-sm shadow-xs',
    ),

    viewClass: (info) => {
      const hasBorderTop = !info.options.headerToolbar && !info.borderlessTop
      const hasBorderBottom = !info.options.footerToolbar && !info.borderlessBottom
      const hasBorderX = !info.borderlessX

      return joinClassNames(
        'bg-(--fc-forma-background) border-(--fc-forma-border)',
        hasBorderTop && 'border-t',
        hasBorderBottom && 'border-b',
        hasBorderX && 'border-x',
        (hasBorderTop && hasBorderX) && 'rounded-t-sm',
        (hasBorderBottom && hasBorderX) && 'rounded-b-sm',
        !info.isHeightAuto && 'overflow-hidden',
      )
    },

    /* Toolbar
    --------------------------------------------------------------------------------------------- */

    toolbarLayout: 'wrap',

    toolbarClass: (info) => joinClassNames(
      'p-3',
      info.layout !== 'none' && 'gap-3',
      'bg-(--fc-forma-background) border-(--fc-forma-border)',
      !info.borderlessX && 'border-x',
    ),
    headerToolbarClass: (info) => joinClassNames(
      'border-b',
      !info.borderlessTop && 'border-t',
      !(info.borderlessTop || info.borderlessX) && 'rounded-t-sm',
    ),
    footerToolbarClass: (info) => joinClassNames(
      'border-t',
      !info.borderlessBottom && 'border-b',
      !(info.borderlessBottom || info.borderlessX) && 'rounded-b-sm',
    ),

    toolbarSectionClass: (info) => info.layout !== 'none' && 'gap-3',
    toolbarTitleClass: 'text-xl',

    buttonGroupClass: 'flex flex-row items-center',
    buttonClass: (info) => joinClassNames(
      'group py-1.5 rounded-sm flex flex-row items-center whitespace-nowrap text-sm',
      info.isIconOnly ? 'px-2' : 'px-3',
      info.isIconOnly
        // ghost-button
        ? mutedHoverButtonClass
        : info.buttonGroup?.hasSelection
          ? info.isSelected
            // select-group SELECTED
            ? selectedButtonClass
            // select-group NOT-selected
            : unselectedButtonClass
          : info.isPrimary
            // primary button
            ? primaryButtonClass
            // secondary button
            : secondaryButtonClass,
    ),

    buttons: {
      prev: {
        iconContent: () => svgs.chevronDown(
          joinClassNames(secondaryButtonIconClass, 'rotate-90 [[dir=rtl]_&]:-rotate-90'),
        )
      },
      next: {
        iconContent: () => svgs.chevronDown(
          joinClassNames(secondaryButtonIconClass, '-rotate-90 [[dir=rtl]_&]:rotate-90'),
        )
      },
      prevYear: {
        iconContent: () => svgs.chevronDoubleLeft(
          joinClassNames(secondaryButtonIconClass, '[[dir=rtl]_&]:rotate-180'),
        )
      },
      nextYear: {
        iconContent: () => svgs.chevronDoubleLeft(
          joinClassNames(secondaryButtonIconClass, 'rotate-180 [[dir=rtl]_&]:rotate-0'),
        )
      },
    },

    /* Popover
    --------------------------------------------------------------------------------------------- */

    popoverCloseContent: () => svgs.dismiss(`size-5 ${mutedFgPressableGroupClass}`),
  },
  views: baseEventCalendarOptions.views,
}
