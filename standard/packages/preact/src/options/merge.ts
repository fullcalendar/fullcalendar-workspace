import { ClassNameInput, ContentGenerator, refineClassName } from '../render-hook/render-hook-types'
import { joinClassNames } from '../util/html'
import { CalendarOptions, ViewOptions } from './options'

type FuncishClassNameInput = ((info: any) => ClassNameInput) | ClassNameInput

const classNamesRe = /(^c|C)lass(Name)?$/
const contentRe = /Content$/
const lifecycleRe = /(DidMount|WillUnmount)$/

/*
A button's options combine like the calendar's top-level ones: classes join, lifecycle callbacks both
run. The rest (text, hint, click, iconClass...) are last-wins. iconContent falls back (`true`) to the
top-level buttonIconContent first, then to the earlier layer's iconContent, kept as fallbackIconContent
(see ButtonIcon)
*/
const BUTTON_MERGE_FUNCS = {
  class: joinFuncishClassNames,
  className: joinFuncishClassNames,
  didMount: mergeLifecycleCallbacks,
  willUnmount: mergeLifecycleCallbacks,
}

// Retain the ordering of the later layer for buttons it replaces.
function mergeButtons(buttons0, buttons1, mergeButton = replaceButton) {
  if (!buttons0 || !buttons1) {
    return buttons1 || buttons0
  }

  const buttons = {}
  for (const name of Object.keys(buttons0)) {
    if (!(name in buttons1)) {
      buttons[name] = buttons0[name]
    }
  }
  for (const name of Object.keys(buttons1)) {
    buttons[name] = name in buttons0 ? mergeButton(buttons0[name], buttons1[name]) : buttons1[name]
  }
  return buttons
}

// Between the user's own layers, each button property simply replaces the previous value.
function replaceButton(button0, button1) {
  return { ...button0, ...button1 }
}

function mergeButtonInput(button0: any, button1: any): any {
  if (!button0 || !button1) {
    return button1 || button0
  }

  const dest = { ...button0 }

  for (const key in button1) {
    const mergeFunc = BUTTON_MERGE_FUNCS[key]

    dest[key] = (mergeFunc && key in button0)
      ? mergeFunc(button0[key], button1[key], key)
      : button1[key]
  }

  if (button1.iconContent == null) {
    dest.iconContent = button0.iconContent
  } else if (button0.iconContent != null) {
    dest.fallbackIconContent = mergeContentInjectors(button0.fallbackIconContent, button0.iconContent)
  }

  return dest
}

export function mergeViewOptionsMap(
  ...hashes: { [view: string]: ViewOptions }[]
): { [view: string]: ViewOptions } {
  const merged: { [view: string]: ViewOptions } = {}

  for (const hash of hashes) {
    for (const viewName in hash) {
      const viewOptions = hash[viewName]

      if (!merged[viewName]) {
        merged[viewName] = viewOptions
      } else {
        merged[viewName] = mergeCalendarOptions(merged[viewName], viewOptions)
      }
    }
  }

  return merged
}

export function mergeCalendarOptions(...optionSets: CalendarOptions[]): any {
  return mergeOptionSets(optionSets, mergeButtonInput)
}

export function mergeUserOptions(...optionSets: CalendarOptions[]): any {
  return mergeOptionSets(optionSets, replaceButton)
}

/*
The developer's options with what setOption() gave since. A value given again replaces the earlier
one, whatever kind of option it is. `buttons` is still per button, per property, as it always was
*/
export function replaceOptions(options: CalendarOptions, laterOptions: CalendarOptions): CalendarOptions {
  let res = { ...options, ...laterOptions }

  if (options.buttons && laterOptions.buttons) {
    res.buttons = mergeButtons(options.buttons, laterOptions.buttons)
  }

  return res
}

function mergeOptionSets(optionSets: CalendarOptions[], mergeButton: typeof mergeButtonInput): any {
  const dest: CalendarOptions = {}

  for (const options of optionSets) {
    for (let name in options) {
      const value = options[name]
      if (!(name in dest)) {
        dest[name] = value
      } else if (name === 'buttons') {
        dest.buttons = mergeButtons(dest.buttons, value, mergeButton)
      } else if (classNamesRe.test(name)) {
        dest[name] = joinFuncishClassNames(dest[name], value, name)
      } else if (contentRe.test(name)) {
        dest[name] = mergeContentInjectors(dest[name], value)
      } else if (lifecycleRe.test(name)) {
        dest[name] = mergeLifecycleCallbacks(dest[name], value)
      } else {
        dest[name] = value
      }
    }
  }

  return dest
}

/*
Called while merging raw option objects, before the normal option refinement pass.
ClassName values are validated here because merging may join raw strings, or build a
combined function that joins raw generator outputs later. Without checking each part
before joinClassNames, invalid values like objects/arrays could be stringified into
valid-looking class strings before refineClassName/refineClassNameGenerator see them.

Ideally this would be a single-pass responsibility: either merge after refinement, or
store unjoined class parts during raw merging and have one later refiner validate and
join all parts. For now, this merge helper validates just enough to avoid corrupting
invalid values before the formal refinement pass.
*/
export function joinFuncishClassNames(
  input0: FuncishClassNameInput, // added to string first
  input1: FuncishClassNameInput,
  optionName: string,
): FuncishClassNameInput {
  const isFunc0 = typeof input0 === 'function'
  const isFunc1 = typeof input1 === 'function'

  if (isFunc0 || isFunc1) {
    return (info: any) => joinClassNames(
      refineClassName(isFunc0 ? input0(info) : input0, optionName),
      refineClassName(isFunc1 ? input1(info) : input1, optionName),
    )
  }

  return joinClassNames(
    refineClassName(input0 as ClassNameInput, optionName),
    refineClassName(input1 as ClassNameInput, optionName),
  )
}

export function mergeContentInjectors(
  contentGenerator0: ContentGenerator<any>, // fallback
  contentGenerator1: ContentGenerator<any>,
): ContentGenerator<any> {
  if (typeof contentGenerator1 === 'function') {
    return (renderProps: any) => {
      const res = contentGenerator1(renderProps)
      if (res === true) { // `true` indicates use-fallback
        if (typeof contentGenerator0 === 'function') {
          return contentGenerator0(renderProps)
        }
        return contentGenerator0
      }
      return res
    }
  }

  if (contentGenerator1 != null) {
    return contentGenerator1
  }

  return contentGenerator0
}

export function mergeLifecycleCallbacks(
  fn0: (...args: any[]) => any, // called first
  fn1: (...args: any[]) => any,
): (...args: any[]) => any {
  if (fn0 && fn1) {
    return (...args: any[]) => {
      fn0(...args)
      fn1(...args)
    }
  }
  return fn0 || fn1
}
