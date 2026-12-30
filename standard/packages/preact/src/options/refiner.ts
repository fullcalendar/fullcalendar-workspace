import { buildLocale, organizeRawLocales, Locale } from '../datelib/locale'
import { memoize } from '../util/memoize'
import { buildPluginHooks } from '../plugins/plugin-system'
import { PluginHooks } from '../plugins/plugin-types'
import { DateEnv } from '../datelib/env'
import { WeekRules, buildWeekRules } from '../datelib/week-rules'
import { DateFormatting } from '../datelib/date-formatting'
import { CmdDateFormatterFunc } from '../datelib/formatting-interface'
import { DurationInput } from '../datelib/duration'
import { CalendarApiImpl } from '../api/CalendarApiImpl'
import { buildViewSpecs, ViewSpec } from '../views/view-spec'
import { ViewConfigInputHash } from '../views/view-config'
import { parseToolbars } from '../toolbar/parse'
import {
  CalendarOptionsRefined,
  CalendarOptions,
  CALENDAR_ONLY_OPTION_REFINERS,
  CALENDAR_DATA_OPTION_REFINERS,
  ViewOptionsRefined,
  BASE_OPTION_DEFAULTS,
  BASE_OPTION_REFINERS,
  VIEW_ONLY_OPTION_REFINERS,
  CALENDAR_LISTENER_REFINERS,
} from './options'
import { GenericRefiners } from './refine'
import { mergeCalendarOptions, mergeUserOptions, replaceOptions } from './merge'
import { globalPlugins } from '../plugins/global-plugins'
import { warn } from '../util/warn'
import { Dictionary, copyInput, isInputEqual, keepEqualValues } from '../util/object'
import { CalendarOptionsData } from '../store/data-types'

/*
The options stage's memo: refines only the options whose input changed, so refined objects keep
their identity (render-hook counts depend on it). Owned by one calendar's store.

Each of the user's layers (the options given, setOption's) is first made stable: a value equal to the
one given last time (`isInputEqual`) is replaced by that one. From then on, a change is a new object.
`invalidate(names)` makes the named options refine again, and count as changed, even when their values
are the same objects (`resetOptions(options, names)`, Vue's nested mutation).
A closure, like the store, so its private state minifies. See planning/input-processing-plan.md
*/
export interface OptionsRefinerCache {
  save(): () => void
  // at call time, as resetOptions always has
  invalidate(optionNames: string[]): void
  computeOptionsData(
    optionOverrides: CalendarOptions,
    dynamicOptionOverrides: CalendarOptions,
    calendarApi: CalendarApiImpl,
  ): CalendarOptionsData
  // for the options data computeOptionsData last returned
  processRawViewOptions(viewSpec: ViewSpec, optionsData: CalendarOptionsData): ViewOptionsRefined
  // the last refinement's raw input and refiners. the API reads them (getOption, on), mid-dispatch too
  readonly currentCalendarOptionsRefiners: any
  readonly currentCalendarOptionsInput: CalendarOptions
  /*
  The calendar options computeOptionsData's last call changed: a new raw value, one removed, or one
  named by `invalidate`. Data options too, though the refined options object stays the same for them
  */
  readonly changedCalendarOptionNames: string[]
  // of those, the ones named by `invalidate`, which may have changed in place
  readonly forcedCalendarOptionNames: string[]
}

/*
One refinement of options given in layers, lowest precedence first: defaults, then the user's
*/
interface OptionsPass {
  defaultLayers: Dictionary[]
  userLayers: Dictionary[]
  userOptions: Dictionary // the user's layers merged, known options only
  refiners: GenericRefiners
  raw: Dictionary // all layers merged
  refined: Dictionary
  changedNames: string[] // a new raw value, removed, or forced. All of them for the first pass
}

const NO_PLUGINS = []

export function createOptionsRefinerCache(): OptionsRefinerCache {
  const organizeRawLocalesMemo = memoize(organizeRawLocales)
  const buildLocaleMemo = memoize(buildLocale)
  const buildDateLocaleMemo = memoize(buildLocale) // from the refined option, which plugin defaults may give
  const buildPluginHooksMemo = memoize(buildPluginHooks)
  const buildCalendarRefinersMemo = memoize(buildCalendarRefiners)
  const buildViewRefinersMemo = memoize(buildViewRefiners)
  const buildDataRefinersMemo = memoize(buildDataRefiners)
  // each part on its own inputs, so a change to the week rules keeps the formatting and what formatters built
  const buildDateFormattingMemo = memoize(buildDateFormatting)
  const buildWeekRulesMemo = memoize(buildWeekRules)
  const buildDateEnvMemo = memoize((formatting: DateFormatting, weekRules: WeekRules) => new DateEnv(formatting, weekRules))
  const parseToolbarsMemo = memoize(parseToolbars)
  // also on how often `views` or `duration` was forced: either may have changed in place
  const buildViewSpecsMemo = memoize((
    pluginViews: ViewConfigInputHash,
    views: ViewConfigInputHash | undefined,
    duration: DurationInput | undefined,
    _forcedCnt: number,
  ) => buildViewSpecs(pluginViews, views, duration))

  // the user's layers, made stable (see above)
  let optionOverrides: CalendarOptions | undefined
  let rawLocales: CalendarOptions['locales'] // the `locales` array last organized
  let dynamicOptionOverrides: CalendarOptions | undefined
  // of the objects in them, as they were last refined. The app may edit one, then give a copy (`[...events]`)
  const inputCopies = new WeakMap<object, unknown>()

  let calendarPass: OptionsPass | undefined
  let viewPass: OptionsPass | undefined
  let optionsData: CalendarOptionsData | undefined

  let optionsForRefining: string[] = []
  let optionsForRefiningView: string[] = [] // the calendar pass's, for the view pass after it
  let lastChangedNames: string[] = [] // computeOptionsData's last call's
  let lastForcedNames: string[] = []
  let viewSpecsForcedCnt = 0

  return {
    // the inputs and results as they are, for a reduction that throws to put back
    save() {
      let saved = [optionOverrides, dynamicOptionOverrides, calendarPass, viewPass, optionsData] as const

      return () => {
        [optionOverrides, dynamicOptionOverrides, calendarPass, viewPass, optionsData] = saved
      }
    },
    invalidate(optionNames) {
      optionsForRefining.push(...optionNames)

      if (optionNames.indexOf('views') !== -1 || optionNames.indexOf('duration') !== -1) {
        viewSpecsForcedCnt++
      }
    },
    computeOptionsData,
    processRawViewOptions,
    get currentCalendarOptionsRefiners() {
      return calendarPass ? calendarPass.refiners : {}
    },
    get currentCalendarOptionsInput() {
      return calendarPass ? calendarPass.raw : {}
    },
    get changedCalendarOptionNames() {
      return lastChangedNames
    },
    get forcedCalendarOptionNames() {
      return lastForcedNames
    },
  }

  function computeOptionsData(
    newOptionOverrides: CalendarOptions,
    newDynamicOptionOverrides: CalendarOptions,
    calendarApi: CalendarApiImpl,
  ): CalendarOptionsData {
    let prevOptionOverrides = optionOverrides
    let prevDynamicOptionOverrides = dynamicOptionOverrides
    optionOverrides = keepEqualValues(optionOverrides, newOptionOverrides, isOptionEqual)
    dynamicOptionOverrides = keepEqualValues(dynamicOptionOverrides, newDynamicOptionOverrides, isOptionEqual)
    copyNewInputs(optionOverrides, prevOptionOverrides)
    copyNewInputs(dynamicOptionOverrides, prevDynamicOptionOverrides)

    if (
      optionsData &&
      !optionsForRefining.length &&
      optionOverrides === prevOptionOverrides &&
      dynamicOptionOverrides === prevDynamicOptionOverrides
    ) {
      lastChangedNames = lastForcedNames = []
      return optionsData
    }

    let pluginHooks = buildPluginHooksMemo(optionOverrides.plugins || NO_PLUGINS, globalPlugins)
    // before the options are merged, so an equal array is kept here too, as when setOption gives the
    // one the options gave. A new one would rebuild the date env, and fire datesSet (#7701)
    let newRawLocales = getUserOption('locales')
    if (!isInputEqual(rawLocales, newRawLocales)) {
      rawLocales = newRawLocales
    }

    let availableLocaleData = organizeRawLocalesMemo(rawLocales)
    let localeDefaults = buildLocaleMemo(
      getUserOption('locale') || availableLocaleData.defaultCode,
      availableLocaleData.map,
    ).options

    lastForcedNames = optionsForRefiningView = optionsForRefining
    optionsForRefining = []

    calendarPass = refineOptionLayers(
      calendarPass,
      [BASE_OPTION_DEFAULTS, ...pluginHooks.optionDefaults, localeDefaults],
      [optionOverrides, dynamicOptionOverrides],
      buildCalendarRefinersMemo(pluginHooks),
      buildDataRefinersMemo(pluginHooks),
      optionsForRefiningView,
      isOptionEqual,
    )
    lastChangedNames = calendarPass.changedNames

    let refinedOptions = calendarPass.refined as CalendarOptionsRefined
    let locale = buildDateLocaleMemo(
      refinedOptions.locale || availableLocaleData.defaultCode,
      availableLocaleData.map,
    )
    let dateFormatting = buildDateFormattingMemo(
      refinedOptions.timeZone,
      locale,
      refinedOptions.weekTextLong,
      refinedOptions.weekTextShort,
      pluginHooks.cmdFormatter,
      refinedOptions.calendarSystem,
    )
    let weekRules = buildWeekRulesMemo(
      locale.week,
      refinedOptions.weekNumberCalculation,
      refinedOptions.firstDay,
    )
    let dateEnv = buildDateEnvMemo(dateFormatting, weekRules)

    let viewSpecs = buildViewSpecsMemo(
      pluginHooks.views,
      getUserOption('views'),
      dynamicOptionOverrides.duration || optionOverrides.duration,
      viewSpecsForcedCnt,
    )
    let toolbarConfig = parseToolbarsMemo(refinedOptions, viewSpecs, calendarApi)

    return optionsData = {
      calendarOptions: refinedOptions,
      pluginHooks,
      dateEnv,
      viewSpecs,
      toolbarConfig,
      localeDefaults,
      availableRawLocales: availableLocaleData.map,
    }
  }

  function isOptionEqual(prevInput: unknown, input: unknown): boolean {
    if (prevInput === input) {
      return true
    }

    let prevCopy = inputCopies.get(prevInput as object)

    // if the app edited the previous one since, that one can't stand in for the new one
    return isInputEqual(prevInput, input) && (!prevCopy || isInputEqual(prevCopy, input))
  }

  function copyNewInputs(layer: CalendarOptions, prevLayer: CalendarOptions = {}) {
    for (let name in layer) {
      let input = layer[name]

      if (typeof input === 'object' && input && (
        input !== prevLayer[name] || optionsForRefining.indexOf(name) !== -1
      )) {
        inputCopies.set(input, copyInput(input))
      }
    }
  }

  // the user's value for an option, setOption's first, else the default
  function getUserOption(optionName: string): any {
    return optionName in dynamicOptionOverrides ? dynamicOptionOverrides[optionName]
      : optionName in optionOverrides ? optionOverrides[optionName]
        : BASE_OPTION_DEFAULTS[optionName]
  }

  /*
  The view's own layers go in among the calendar's: its defaults above the plugins', its options (from
  the `views` option) above the options given. An option no view layer sets is the calendar's
  */
  function processRawViewOptions(viewSpec: ViewSpec, { pluginHooks, localeDefaults }: CalendarOptionsData): ViewOptionsRefined {
    viewPass = refineOptionLayers(
      viewPass,
      [BASE_OPTION_DEFAULTS, ...pluginHooks.optionDefaults, viewSpec.optionDefaults, localeDefaults],
      [optionOverrides, viewSpec.optionOverrides, dynamicOptionOverrides],
      buildViewRefinersMemo(pluginHooks),
      buildDataRefinersMemo(pluginHooks),
      optionsForRefiningView,
      isOptionEqual,
      calendarPass,
    )
    optionsForRefiningView = []

    return viewPass.refined as ViewOptionsRefined
  }
}

/*
Merges the layers and refines the result, but only the options that changed and the forced ones. The
rest keep their raw and refined values, and the refined object stays the same if nothing changed.

The user's layers are merged first. An option keeps its previous merged value if no user layer changed
it (by identity, or added or removed), or if its new one is equal (`isInputEqual`), as when setOption
gives the value the options gave. Then an option changed if that merged value did, or a default did.
An option whose merged value is the same as in `shared` (the calendar's pass, for a view's) takes its
refined value from there. Data options are merged and compared, but not refined, so if only they
changed, the refined object is the same
*/
function refineOptionLayers(
  prev: OptionsPass | undefined,
  defaultLayers: Dictionary[],
  userLayers: Dictionary[],
  refiners: GenericRefiners,
  dataRefiners: GenericRefiners, // known, and in `raw`, but not refined
  forcedNames: string[],
  isOptionEqual: (prevInput: unknown, input: unknown) => boolean,
  shared?: OptionsPass,
): OptionsPass {
  let canReuse = prev && prev.refiners === refiners && prev.defaultLayers.length === defaultLayers.length
  // the last layer is setOption's
  let userOptions = filterKnownOptions(
    replaceOptions(mergeUserOptions(...userLayers.slice(0, -1)), userLayers[userLayers.length - 1]),
    refiners,
    dataRefiners,
  )

  if (canReuse) {
    let changedNames = diffLayers(prev.userLayers, userLayers)

    for (let name in userOptions) {
      if (
        name in prev.userOptions &&
        forcedNames.indexOf(name) === -1 && // may have changed in place, in any layer
        (changedNames.indexOf(name) === -1 || isOptionEqual(prev.userOptions[name], userOptions[name]))
      ) {
        userOptions[name] = prev.userOptions[name]
      }
    }
  }

  let changedNames = canReuse
    ? diffLayers([...prev.defaultLayers, prev.userOptions], [...defaultLayers, userOptions]).concat(forcedNames)
    : undefined // all of them

  if (changedNames && !changedNames.length) {
    // the same raw and refined objects
    return { ...prev, defaultLayers, userLayers, changedNames: [] }
  }

  let raw = mergeCalendarOptions(...defaultLayers, userOptions)
  let refined: Dictionary = {}
  let changedRawNames: string[] = []

  for (let name in raw) {
    if (changedNames && changedNames.indexOf(name) === -1) {
      raw[name] = prev.raw[name] // merging may have made a new, equal one
      if (name in prev.refined) {
        refined[name] = prev.refined[name]
      }
    } else {
      // given as `undefined` is the same as not given
      if (!prev || raw[name] !== prev.raw[name] || forcedNames.indexOf(name) !== -1) {
        changedRawNames.push(name)
      }

      if (shared && raw[name] === shared.raw[name] && name in shared.refined) {
        refined[name] = shared.refined[name]
      } else if (refiners[name] && raw[name] !== undefined) {
        // an option given as `undefined` stays that, not refined. The views fall back to their own
        // defaults for some (fullcalendar-architecture's bugs/options-explicitly-undefined.md)
        refined[name] = refiners[name](raw[name], name)
      }
    }
  }

  if (prev) {
    for (let name in prev.raw) {
      if (!(name in raw) && prev.raw[name] !== undefined) {
        changedRawNames.push(name) // removed
      }
    }
  }

  if (changedNames && changedNames.every((name) => dataRefiners[name])) {
    refined = prev.refined // only data options changed, which aren't refined
  }

  return { defaultLayers, userLayers, userOptions, refiners, raw, refined, changedNames: changedRawNames }
}

// the names of the options any layer changed, by identity, added or removed
function diffLayers(prevLayers: Dictionary[], layers: Dictionary[]): string[] {
  let changedNames: string[] = []

  for (let i = 0; i < layers.length; i++) {
    let prevLayer = prevLayers[i]
    let layer = layers[i]

    if (prevLayer !== layer) {
      for (let name in prevLayer) {
        if (!(name in layer)) {
          changedNames.push(name)
        }
      }
      for (let name in layer) {
        if (!(name in prevLayer) || prevLayer[name] !== layer[name]) {
          changedNames.push(name)
        }
      }
    }
  }

  return changedNames
}

function buildCalendarRefiners(pluginHooks: PluginHooks): GenericRefiners {
  return {
    ...BASE_OPTION_REFINERS,
    ...CALENDAR_LISTENER_REFINERS,
    ...CALENDAR_ONLY_OPTION_REFINERS,
    ...pluginHooks.listenerRefiners,
    ...pluginHooks.optionRefiners,
  }
}

function buildDataRefiners(pluginHooks: PluginHooks): GenericRefiners {
  return { ...CALENDAR_DATA_OPTION_REFINERS, ...pluginHooks.dataOptionRefiners }
}

function buildViewRefiners(pluginHooks: PluginHooks): GenericRefiners {
  return {
    ...BASE_OPTION_REFINERS,
    ...CALENDAR_LISTENER_REFINERS,
    ...CALENDAR_ONLY_OPTION_REFINERS,
    ...VIEW_ONLY_OPTION_REFINERS,
    ...pluginHooks.listenerRefiners,
    ...pluginHooks.optionRefiners,
  }
}

function buildDateFormatting(
  timeZone: string,
  locale: Locale,
  weekTextLong: string,
  weekTextShort: string,
  cmdFormatter: CmdDateFormatterFunc | undefined,
  calendarSystem: CalendarOptions['calendarSystem'],
): DateFormatting {
  return new DateFormatting({
    calendarSystem,
    timeZone,
    locale,
    weekTextLong,
    weekTextShort,
    cmdFormatter,
  })
}

const warnedUnknownOptions: { [optionName: string]: true } = {}

function filterKnownOptions(options: any, optionRefiners: any, dataRefiners: any): any {
  const knownOptions: any = {}

  for (const optionName in options) {
    if (optionRefiners[optionName] || dataRefiners[optionName]) {
      knownOptions[optionName] = options[optionName]
    } else if (!warnedUnknownOptions[optionName]) {
      warn(`Unknown option \`${optionName}\`.`)
      warnedUnknownOptions[optionName] = true
    }
  }

  return knownOptions
}
