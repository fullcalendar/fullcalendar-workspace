import { valuesIdentical } from './misc'

export function flatArray<Item>(levels: readonly (readonly Item[])[]): Item[] {
  const items: Item[] = []
  for (const level of levels) {
    for (const item of level) {
      items.push(item)
    }
  }
  return items
}

export function removeExact(array: any[], exactItem) {
  let removeCnt = 0
  let i = 0

  while (i < array.length) {
    if (array[i] === exactItem) {
      array.splice(i, 1)
      removeCnt += 1
    } else {
      i += 1
    }
  }

  return removeCnt
}

export function isArraysEqual(
  array0: any[],
  array1: any[],
  itemsEqual = valuesIdentical,
) {
  if (array0 === array1) {
    return true
  }

  let len = array0.length
  let i

  if (len !== array1.length) { // not array? or not same length?
    return false
  }

  for (i = 0; i < len; i += 1) {
    if (!itemsEqual(array0[i], array1[i])) {
      return false
    }
  }

  return true
}
