import { buildLocale, RawLocaleInfo, organizeRawLocales, LocaleSingularArg } from '../datelib/locale'
import { memoize } from '../util/memoize'
import { buildBuildPluginHooks } from '../plugins/plugin-system'
import { PluginHooks } from '../plugins/plugin-types'
import { DateEnv } from '@full-ui/headless-calendar'
import { CalendarApiImpl } from '../api/CalendarApiImpl'
import { buildViewSpecs, ViewSpec } from '../views/view-spec'
import { parseToolbars } from '../toolbar/parse'
import {
  CalendarOptionsRefined,
  CalendarOptions,
  CALENDAR_ONLY_OPTION_REFINERS,
  ViewOptions,
  ViewOptionsRefined,
  BASE_OPTION_DEFAULTS,
  BASE_OPTION_REFINERS,
  VIEW_ONLY_OPTION_REFINERS,
  CALENDAR_LISTENER_REFINERS,
} from './options'
import { isMergedPropsEqual, mergeCalendarOptions, mergeUserOptions } from './merge'
import { globalPlugins } from '../plugins/global-plugins'
import { warn } from '../util/warn'
import { isMaybePropsEqualShallow, isMaybeDateRangeInputsEqual } from '../util/object'
import { isMaybeArraysEqual } from '../util/array'
import { isMaybeButtonInputsEqual } from './merge'
import { CalendarOptionsData } from '../store/data-types'

/*
The options stage's memo: refines only the options whose raw value changed, so refined objects keep
their identity (render-hook counts depend on it). Owned by one calendar's store.
`invalidate(names)` makes the named options refine again, and their change handlers run, even when
their raw values are the same objects (`resetOptions(options, names)`, Vue's nested mutation).
A closure, like the store, so its private state minifies. See planning/phase-9-store.md
*/
export interface OptionsRefinerCache {
  // at call time, as resetOptions always has
  invalidate(optionNames: string[]): void
  // the options whose change handlers must run even if unchanged. clears them
  takeOptionsForHandling(): string[]
  computeOptionsData(
    optionOverrides: CalendarOptions,
    dynamicOptionOverrides: CalendarOptions,
    calendarApi: CalendarApiImpl,
  ): CalendarOptionsData
  processRawViewOptions(
    viewSpec: ViewSpec,
    pluginHooks: PluginHooks,
    localeDefaults: CalendarOptions,
    optionOverrides: CalendarOptions,
    dynamicOptionOverrides: CalendarOptions,
  ): ViewOptionsRefined
  // the last refinement's raw input and refiners. the API reads them (getOption, on), mid-dispatch too
  readonly currentCalendarOptionsRefiners: any
  readonly currentCalendarOptionsInput: CalendarOptions
}

export function createOptionsRefinerCache(): OptionsRefinerCache {
  const organizeRawLocalesMemo = memoize(organizeRawLocales)
  const buildLocaleMemo = memoize(buildLocale)
  const buildPluginHooks = buildBuildPluginHooks()
  const buildDateEnvMemo = memoize(buildDateEnv)
  const parseToolbarsMemo = memoize(parseToolbars)
  const buildViewSpecsMemo = memoize(buildViewSpecs)

  let currentCalendarOptionsRefiners: any = {}
  let currentCalendarOptionsInput: CalendarOptions = {}
  let currentCalendarOptionsRefined: CalendarOptionsRefined = ({} as any)
  let currentViewOptionsInput: ViewOptions = {}
  let currentViewOptionsRefined: ViewOptionsRefined = ({} as any)

  let stableOptionOverrides: CalendarOptions
  let stableDynamicOptionOverrides: CalendarOptions
  let stableCalendarOptionsData: CalendarOptionsData
  let optionsForRefining: string[] = []
  let optionsForHandling: string[] = []

  return {
    invalidate(optionNames) {
      optionsForRefining.push(...optionNames)
    },
    takeOptionsForHandling() {
      const optionNames = optionsForHandling
      optionsForHandling = []
      return optionNames
    },
    computeOptionsData,
    processRawViewOptions,
    get currentCalendarOptionsRefiners() {
      return currentCalendarOptionsRefiners
    },
    get currentCalendarOptionsInput() {
      return currentCalendarOptionsInput
    },
  }

  function computeOptionsData(
    optionOverrides: CalendarOptions,
    dynamicOptionOverrides: CalendarOptions,
    calendarApi: CalendarApiImpl,
  ): CalendarOptionsData {
    // TODO: blacklist options that are handled by optionChangeHandlers

    if (
      !optionsForRefining.length &&
      optionOverrides === stableOptionOverrides &&
      dynamicOptionOverrides === stableDynamicOptionOverrides
    ) {
      return stableCalendarOptionsData
    }

    let {
      refinedOptions, pluginHooks, localeDefaults, availableLocaleData,
    } = processRawCalendarOptions(optionOverrides, dynamicOptionOverrides)

    let dateEnv = buildDateEnvMemo(
      refinedOptions.timeZone,
      refinedOptions.locale,
      refinedOptions.weekNumberCalculation,
      refinedOptions.firstDay,
      refinedOptions.weekTextLong,
      refinedOptions.weekTextShort,
      pluginHooks,
      availableLocaleData,
    )

    let viewSpecs = buildViewSpecsMemo(pluginHooks.views, stableOptionOverrides, stableDynamicOptionOverrides)
    let toolbarConfig = parseToolbarsMemo(refinedOptions, viewSpecs, calendarApi)

    return stableCalendarOptionsData = {
      calendarOptions: refinedOptions,
      pluginHooks,
      dateEnv,
      viewSpecs,
      toolbarConfig,
      localeDefaults,
      availableRawLocales: availableLocaleData.map,
    }
  }

  // always called from behind a memoizer
  function processRawCalendarOptions(optionOverrides: CalendarOptions, dynamicOptionOverrides: CalendarOptions) {
    let { locales, locale } = mergeCalendarOptions(
      BASE_OPTION_DEFAULTS as any,
      optionOverrides,
      dynamicOptionOverrides,
    )
    let availableLocaleData = organizeRawLocalesMemo(locales)
    let availableRawLocales = availableLocaleData.map
    let localeDefaults = buildLocaleMemo(locale || availableLocaleData.defaultCode, availableRawLocales).options
    let pluginHooks = buildPluginHooks(optionOverrides.plugins || [], globalPlugins)

    let refiners = currentCalendarOptionsRefiners = {
      ...BASE_OPTION_REFINERS,
      ...CALENDAR_LISTENER_REFINERS,
      ...CALENDAR_ONLY_OPTION_REFINERS,
      ...pluginHooks.listenerRefiners,
      ...pluginHooks.optionRefiners,
    }
    let comparators = { ...OPTION_COMPARATORS, ...pluginHooks.optionComparators }
    let raw = mergeCalendarOptions(
      BASE_OPTION_DEFAULTS as any,
      ...pluginHooks.optionDefaults,
      localeDefaults,
      filterKnownOptions(
        mergeUserOptions(
          optionOverrides,
          dynamicOptionOverrides,
        ),
        refiners,
      )
    )

    let refined: Partial<CalendarOptionsRefined> = {}
    let currentRaw = currentCalendarOptionsInput
    let currentRefined = currentCalendarOptionsRefined
    let anyChanges = false

    for (let optionName in raw) {
      if (
        optionsForRefining.indexOf(optionName) === -1 && (
          raw[optionName] === currentRaw[optionName] || (
            comparators[optionName] &&
            (optionName in currentRaw) &&
            comparators[optionName](currentRaw[optionName], raw[optionName])
          ) || isMergedPropsEqual(currentRaw[optionName], raw[optionName])
        )
      ) {
        refined[optionName] = currentRefined[optionName]
      } else if (refiners[optionName]) {
        refined[optionName] = refiners[optionName](raw[optionName], optionName)
        anyChanges = true
      }
    }

    if (anyChanges) {
      currentCalendarOptionsInput = raw
      currentCalendarOptionsRefined = refined as CalendarOptionsRefined

      stableOptionOverrides = optionOverrides
      stableDynamicOptionOverrides = dynamicOptionOverrides
    }

    optionsForHandling.push(...optionsForRefining)
    optionsForRefining = []

    return {
      refinedOptions: currentCalendarOptionsRefined,
      pluginHooks,
      availableLocaleData,
      localeDefaults,
    }
  }

  function processRawViewOptions(
    viewSpec: ViewSpec,
    pluginHooks: PluginHooks,
    localeDefaults: CalendarOptions,
    optionOverrides: CalendarOptions,
    dynamicOptionOverrides: CalendarOptions,
  ): ViewOptionsRefined {
    let refiners = {
      ...BASE_OPTION_REFINERS,
      ...CALENDAR_LISTENER_REFINERS,
      ...CALENDAR_ONLY_OPTION_REFINERS,
      ...VIEW_ONLY_OPTION_REFINERS,
      ...pluginHooks.listenerRefiners,
      ...pluginHooks.optionRefiners,
    }
    let comparators = { ...OPTION_COMPARATORS, ...pluginHooks.optionComparators }
    let raw = mergeCalendarOptions(
      BASE_OPTION_DEFAULTS as any,
      ...pluginHooks.optionDefaults,
      viewSpec.optionDefaults,
      localeDefaults,
      filterKnownOptions(
        mergeUserOptions(
          optionOverrides,
          viewSpec.optionOverrides,
          dynamicOptionOverrides,
        ),
        refiners,
      ),
    )
    let refined: Partial<ViewOptionsRefined> = {}
    let currentRaw = currentViewOptionsInput
    let currentRefined = currentViewOptionsRefined
    let anyChanges = false

    for (let optionName in raw) {
      if (
        raw[optionName] === currentRaw[optionName] || (
          comparators[optionName] &&
          comparators[optionName](raw[optionName], currentRaw[optionName])
        ) || isMergedPropsEqual(currentRaw[optionName], raw[optionName])
      ) {
        refined[optionName] = currentRefined[optionName]
      } else {
        if (
          raw[optionName] === currentCalendarOptionsInput[optionName] ||
          (comparators[optionName] &&
            comparators[optionName](raw[optionName], currentCalendarOptionsInput[optionName]))
        ) {
          if (optionName in currentCalendarOptionsRefined) { // might be an "extra" prop
            refined[optionName] = currentCalendarOptionsRefined[optionName]
          }
        } else if (refiners[optionName]) {
          refined[optionName] = refiners[optionName](raw[optionName], optionName)
        }

        anyChanges = true
      }
    }

    if (anyChanges) {
      currentViewOptionsInput = raw
      currentViewOptionsRefined = refined as ViewOptionsRefined
    }

    return currentViewOptionsRefined
  }
}

function buildDateEnv(
  timeZone: string,
  explicitLocale: LocaleSingularArg,
  weekNumberCalculation,
  firstDay: number | undefined,
  weekTextLong,
  weekTextShort,
  pluginHooks: PluginHooks,
  availableLocaleData: RawLocaleInfo,
) {
  let locale = buildLocale(explicitLocale || availableLocaleData.defaultCode, availableLocaleData.map)

  return new DateEnv({
    calendarSystem: 'gregory', // TODO: make this a setting
    timeZone,
    locale,
    weekNumberCalculation,
    firstDay,
    weekTextLong,
    weekTextShort,
    cmdFormatter: pluginHooks.cmdFormatter,
  })
}

const warnedUnknownOptions: { [optionName: string]: true } = {}

function filterKnownOptions(options: any, optionRefiners: any): any {
  const knownOptions: any = {}

  for (const optionName in options) {
    if (optionRefiners[optionName]) {
      knownOptions[optionName] = options[optionName]
    } else if (!warnedUnknownOptions[optionName]) {
      warn(`Unknown option \`${optionName}\`.`)
      warnedUnknownOptions[optionName] = true
    }
  }

  return knownOptions
}

/*
Options whose raw values compare by more than identity, so an equal-but-new value (a React re-render's)
isn't a change. Plugins add theirs (optionComparators). Somewhat tracks merge.ts's customMergeFuncs
*/
const OPTION_COMPARATORS: {
  [optionName in keyof CalendarOptions]: (a: CalendarOptions[optionName], b: CalendarOptions[optionName]) => boolean
} = {
  // Unfortunately always need 'maybe' to handle undefined inital value, because of the options refiner (OptionsRefinerCache)
  dateIncrement: isMaybePropsEqualShallow,
  headerToolbar: isMaybePropsEqualShallow,
  footerToolbar: isMaybePropsEqualShallow,
  buttons: isMaybeButtonInputsEqual, // combined per-button functions compare by their parts
  plugins: isMaybeArraysEqual,
  events: isMaybeArraysEqual,
  eventSources: isMaybeArraysEqual,
  // otherwise, an equal-but-new value, like from a React rerender, rebuilds the date profile (#7069)
  validRange: isMaybeDateRangeInputsEqual,
  visibleRange: isMaybeDateRangeInputsEqual,
  hiddenDays: isMaybeArraysEqual,
}
