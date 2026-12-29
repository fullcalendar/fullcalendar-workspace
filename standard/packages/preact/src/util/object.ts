export type Dictionary = Record<string, any>

import { valuesIdentical } from './misc'
import { isArraysEqual } from './array'

const { hasOwnProperty } = Object.prototype

// Filter / Map
// -------------------------------------------------------------------------------------------------

export function filterHash(hash, func) {
  let filtered = Object.create(Object.getPrototypeOf(hash))

  for (let key in hash) {
    if (func(hash[key], key)) {
      filtered[key] = hash[key]
    }
  }

  return filtered
}

export function mapHash<InputItem, OutputItem>(
  hash: { [key: string]: InputItem },
  func: (input: InputItem, key: string) => OutputItem,
): { [key: string]: OutputItem } {
  let newHash = hash && Object.getPrototypeOf(hash) === null ? Object.create(null) : {}

  for (let key in hash) {
    newHash[key] = func(hash[key], key)
  }

  return newHash
}

// Conversion
// -------------------------------------------------------------------------------------------------

// Can't use Object.values yet because no es2015 support
// TODO: reassess browser support
// https://caniuse.com/?search=object.values
export function hashValuesToArray(obj) {
  let a = []

  for (let key in obj) {
    a.push(obj[key])
  }

  return a
}

// TODO: rename to stringArrayToHash or something
export function arrayToHash(a): { [key: string]: true } {
  let hash = {}

  for (let item of a) {
    hash[item] = true
  }

  return hash
}

export function buildHashFromArray<Item, ItemRes>(
  a: Item[],
  func: (item: Item, index: number) => [ string, ItemRes ],
) {
  let hash: { [key: string]: ItemRes } = {}

  for (let i = 0; i < a.length; i += 1) {
    let tuple = func(a[i], i)
    hash[tuple[0]] = tuple[1]
  }

  return hash
}

// Equality
// -------------------------------------------------------------------------------------------------

export function isPropsEqualWithFunc(
  props0: any,
  props1: any,
  valuesEqual: ((val0: any, val1: any, key: string | symbol) => boolean),
) {
  if (props0 === props1) {
    return true
  }

  for (let key in props0) {
    if (hasOwnProperty.call(props0, key)) {
      if (!(key in props1)) {
        return false
      }
    }
  }

  for (let key in props1) {
    if (hasOwnProperty.call(props1, key)) {
      if (!(key in props0) || !valuesEqual(props0[key], props1[key], key)) {
        return false
      }
    }
  }

  return true
}

export function isPropsEqualShallow(props0: any, props1: any) {
  return isPropsEqualWithFunc(props0, props1, valuesIdentical)
}

const MAX_INPUT_DEPTH = 4 // where a plain object counts as one value

/*
Whether two inputs, as an app gives them (option values, say), are the same input, so that a new but
equal value, like one a React render builds again, isn't a change. The value's shape decides how deep
it looks:
- dates, by their time
- arrays, by their items, each the same object or an equal date. No deeper: a new array of new event
  objects is new data
- plain objects, by their values, each compared by this rule, a few levels deep (`views` > a view >
  `buttons` > a button is the deepest option). One with symbol keys is never equal to another
Anything else, such as a function or a class instance, must be the same object.
`depth` starts it deeper, so it looks less deep. With `mayBeEdited`, the app may have edited an object in
place, so the same object isn't proof of the same values, and counts as a change
*/
export function isInputEqual(input0: any, input1: any, depth = 0, mayBeEdited = false): boolean {
  if (input0 === input1) {
    return !mayBeEdited || typeof input0 !== 'object' || !input0
  }

  if (input0 instanceof Date && input1 instanceof Date) {
    return input0.valueOf() === input1.valueOf()
  }

  if (depth <= MAX_INPUT_DEPTH && Array.isArray(input0) && Array.isArray(input1)) {
    return isArraysEqual(input0, input1, (item0, item1) => (
      isInputEqual(item0, item1, MAX_INPUT_DEPTH + 1, mayBeEdited)
    ))
  }

  if (
    depth < MAX_INPUT_DEPTH && isPlainObject(input0) && isPlainObject(input1) &&
    !Object.getOwnPropertySymbols(input0).length && !Object.getOwnPropertySymbols(input1).length
  ) {
    return isPropsEqualWithFunc(input0, input1, (val0, val1) => isInputEqual(val0, val1, depth + 1, mayBeEdited))
  }

  return false
}

/*
A copy to compare with later (`isInputEqual`, from the same `depth`), since the app may edit its object:
of everything the comparison looks inside. An array's items, and what's deeper, are the same objects
*/
export function copyInput(input: any, depth = 0): any {
  if (input instanceof Date) {
    return new Date(input)
  }

  if (depth <= MAX_INPUT_DEPTH && Array.isArray(input)) {
    return input.map((item) => item instanceof Date ? new Date(item) : item)
  }

  if (depth < MAX_INPUT_DEPTH && isPlainObject(input)) {
    let copy = { ...input } // with any symbol keys

    for (let key in copy) {
      copy[key] = copyInput(copy[key], depth + 1)
    }

    return copy
  }

  return input
}

/*
The new values, where each value equal to the previous one under its key is that one. The previous
object itself if nothing changed, in the same key order, so a change is a new object, at both levels.
For the user's options, and the parsed events and resources, whose unchanged items then keep their
identity (the views re-render only what's new)
*/
export function keepEqualValues<Values extends object>(
  prevValues: Values | undefined,
  values: Values,
  isEqual?: (prevValue: any, value: any) => boolean, // when they're not the same object
): Values {
  if (!prevValues) {
    return values
  }

  let prevKeys = Object.keys(prevValues)
  let keptValues: Values = Object.create(Object.getPrototypeOf(values))
  let isSame = prevKeys.length === Object.keys(values).length
  let i = 0

  for (let key in values) {
    let prevValue = prevValues[key]

    if (key in prevValues && (prevValue === values[key] || (isEqual && isEqual(prevValue, values[key])))) {
      keptValues[key] = prevValue
    } else {
      keptValues[key] = values[key]
      isSame = false
    }

    if (prevKeys[i++] !== key) {
      isSame = false // reordered, as resources may be
    }
  }

  return isSame ? prevValues : keptValues
}

/*
Whether two parsed items (event defs and instances, resources) are the same: their own fields one level
deep (`ui`, `range`). Anything below is what the app gave (in `extendedProps`). There, a new object counts
as a change, since other items may share it, and so does the same one, which the app may have edited
*/
export function isItemEqual(prevItem: unknown, item: unknown): boolean {
  return isInputEqual(prevItem, item, MAX_INPUT_DEPTH - 2, true)
}

export function isPlainObject(input: any): boolean {
  if (typeof input === 'object' && input) {
    let proto = Object.getPrototypeOf(input)
    return proto === Object.prototype || proto === null
  }
  return false
}

export function isPropsEqualWithMap(
  props0: any,
  props1: any,
  equalityFuncMap: {
    [key: string | symbol]: (val0: any, val1: any) => boolean
  },
  // debugMessage?: string
) {
  return isPropsEqualWithFunc(
    props0,
    props1,
    (val0, val1, key) => {
      const equalityFunc = equalityFuncMap[key]
      const isEqual = equalityFunc
        ? equalityFunc(val0, val1)
        : val0 === val1

      // if (debugMessage && !isEqual) {
      //   console.log(
      //     debugMessage, key, 'NOT EQUAL', 'rerunning...',
      //     equalityFunc
      //       ? equalityFunc(val0, val1)
      //       : val0 === val1
      //   )
      // }

      return isEqual
    },
  )
}

/*
Returns array of keys
*/
export function getUnequalProps(props0, props1) {
  let keys: string[] = []

  for (let key in props0) {
    if (hasOwnProperty.call(props0, key)) {
      if (!(key in props1)) {
        keys.push(key)
      }
    }
  }

  for (let key in props1) {
    if (hasOwnProperty.call(props1, key)) {
      if (props0[key] !== props1[key]) {
        keys.push(key)
      }
    }
  }

  return keys
}

// Merge
// -------------------------------------------------------------------------------------------------

export function mergeMaybePropsDepth1(props0: any, props1: any) {
  if (!props0 || !props1) {
    return props1 || props0
  }
  return mergePropsWithFunc(props0, props1, mergePropsShallow)
}

export function mergePropsWithFunc(
  props0: any,
  props1: any,
  mergeValues: ((val0: any, val1: any) => any),
) {
  const dest: any = {}

  for (let key in props0) {
    if (hasOwnProperty.call(props0, key)) {
      if (!(key in props1)) {
        dest[key] = props0[key]
      }
    }
  }

  for (let key in props1) {
    if (hasOwnProperty.call(props1, key)) {
      if (!(key in props0)) {
        dest[key] = props1[key]
      } else {
        dest[key] = mergeValues(props0[key], props1[key])
      }
    }
  }

  return dest
}

// Could return something falsy
export function mergeMaybePropsShallow(props0: any, props1: any) {
  if (
    typeof props0 === 'object' && props0 && // non-null object
    typeof props1 === 'object' && props1
  ) {
    return mergePropsShallow(props0, props1)
  }

  if (props1 === undefined) {
    return props0
  }

  return props1
}

export function mergePropsShallow(props0: any, props1: any) {
  return Object.assign({}, props0, props1)
}
