import { describe, expect, it } from 'vitest'
import { reconcileList, type Entry } from '../../../preact/src/data-sources/reconcile'

// Matching a new list with the previous one, and parsing only what changed
describe('reconcileList', () => {
  interface Raw { id?: string | number, title: string, [other: string]: unknown }
  interface Item { title: string }

  let parsed: string[] = []

  function reconcile(
    prev: Entry<Item>[],
    raws: Raw[],
    { inputs = raws, mayBeEdited = false, isStale = false } = {},
  ): Entry<Item>[] {
    parsed = []
    return reconcileList(
      prev, raws, inputs,
      (input) => { parsed.push(input.title); return input.title ? { title: input.title } : null },
      mayBeEdited, isStale, raws !== inputs,
    )
  }

  const getIds = (entries: Entry<Item>[]) => entries.map((entry) => entry.id)

  it('skips the same object, without looking inside', () => {
    const raws = [{ title: 'a' }, { title: 'b' }]
    const entries = reconcile([], raws)
    expect(parsed).toEqual(['a', 'b'])

    raws[0].title = 'a, edited'
    const nextEntries = reconcile(entries, [...raws, { title: 'c' }])
    expect(parsed).toEqual(['c'])
    expect(getIds(nextEntries).slice(0, 2)).toEqual(getIds(entries))
    expect(nextEntries[0].item).toBe(entries[0].item)
  })

  it('skips an equal object with the same public id', () => {
    const tags = ['x']
    const date = new Date('2026-01-01')
    const raws = [{ id: 1, title: 'a', tags, date }]
    const entries = reconcile([], raws)
    const nextEntries = reconcile(entries, [{ id: '1', title: 'a', tags: ['x'], date: new Date(date) }])
    expect(parsed).toEqual(['a']) // 1 isn't '1', though it's the same event
    expect(nextEntries[0].id).toBe(entries[0].id)
    reconcile(entries, [{ id: 1, title: 'a', tags: ['x'], date: new Date(date) }])
    expect(parsed).toEqual([])
  })

  it('parses an object with a new object inside', () => {
    const entries = reconcile([], [{ id: 'a', title: 'a', dept: { name: 'x' } }])
    reconcile(entries, [{ id: 'a', title: 'a', dept: { name: 'x' } }])
    expect(parsed).toEqual(['a'])
  })

  it('finds an edit made in place before copies were passed', () => {
    const raws = [{ id: 'a', title: 'a' }]
    const entries = reconcile([], raws)
    raws[0].title = 'a, edited'
    reconcile(entries, raws.map((raw) => ({ ...raw })))
    expect(parsed).toEqual(['a, edited'])
  })

  it('treats an equal object without a public id as new', () => {
    const entries = reconcile([], [{ title: 'a' }])
    const nextEntries = reconcile(entries, [{ title: 'a' }])
    expect(parsed).toEqual(['a'])
    expect(nextEntries[0].id).not.toBe(entries[0].id)
  })

  it('pairs the same objects first, then the n-th of those left with a public id', () => {
    const [a1, a2, a3] = ['a1', 'a2', 'a3'].map((title) => ({ id: 'a', title }))
    const entries = reconcile([], [a1, a2, a3])
    const ids = getIds(entries)

    // a new object before the ones it shares an id with doesn't take the entry of one of them
    const nextEntries = reconcile(entries, [{ id: 'a', title: 'new' }, a2, a3])
    expect(parsed).toEqual(['new'])
    expect(getIds(nextEntries)).toEqual(ids)

    const movedEntries = reconcile(entries, [a3, { id: 'a', title: 'x' }, a1, { id: 'a', title: 'y' }])
    expect(parsed).toEqual(['x', 'y'])
    expect(getIds(movedEntries).slice(0, 3)).toEqual([ids[2], ids[1], ids[0]])
    expect(ids).not.toContain(movedEntries[3].id)
  })

  it('gives the same object given twice two entries', () => {
    const raw = { id: 'a', title: 'a' }
    const entries = reconcile([], [raw, raw])
    expect(new Set(getIds(entries)).size).toBe(2)
    expect(getIds(reconcile(entries, [raw, raw]))).toEqual(getIds(entries))
    expect(parsed).toEqual([])
  })

  it('looks inside the same objects when they may be edited', () => {
    const raws = [
      { title: 'plain' },
      { title: 'edited' },
      { title: 'array', tags: ['x'] },
      { title: 'date', date: new Date('2026-01-01') },
      { title: 'nested', dept: { name: 'x' } },
      { title: 'function', run() {} },
      { title: 'null', dept: null },
    ]
    const entries = reconcile([], raws)
    raws[1].title = 'edited, changed'
    const nextEntries = reconcile(entries, raws, { mayBeEdited: true })
    // the object in one may have changed. An array and a date are compared with a copy
    expect(parsed).toEqual(['edited, changed', 'nested'])
    expect(getIds(nextEntries)).toEqual(getIds(entries))
    ;(raws[2] as any).tags.push('y')
    ;(raws[3] as any).date.setDate(5)
    reconcile(nextEntries, raws, { mayBeEdited: true })
    expect(parsed).toEqual(['array', 'date', 'nested'])
  })

  it('parses everything again when stale, and keeps the ids', () => {
    const raws = [{ title: 'a' }, { id: 'b', title: 'b' }]
    const entries = reconcile([], raws)
    const nextEntries = reconcile(entries, [raws[0], { ...raws[1] }], { isStale: true })
    expect(parsed).toEqual(['a', 'b'])
    expect(getIds(nextEntries)).toEqual(getIds(entries))
  })

  it('matches by the object given, and compares what a transform returned', () => {
    const raws = [{ title: 'a' }, { title: 'b' }]
    const transform = (suffix: string) => raws.map((raw) => ({ ...raw, title: raw.title + suffix }))
    const entries = reconcile([], raws, { inputs: transform('1') })
    const sameEntries = reconcile(entries, raws, { inputs: transform('1') })
    expect(parsed).toEqual([])
    const nextEntries = reconcile(sameEntries, raws, { inputs: transform('2') })
    expect(parsed).toEqual(['a2', 'b2'])
    expect(getIds(nextEntries)).toEqual(getIds(entries))
  })

  it('remembers an invalid one', () => {
    const raws = [{ title: '' }]
    const entries = reconcile([], raws)
    expect(entries[0].item).toBe(null)
    reconcile(entries, raws)
    expect(parsed).toEqual([])
    raws[0] = { ...raws[0], title: 'a' }
    expect(reconcile(entries, raws)[0].item).toEqual({ title: 'a' })
  })

  it('always parses a class instance that may be edited, or that is new', () => {
    class Model { id = 'a'; get title() { return 'a' } }
    const raw = new Model() as any
    const entries = reconcile([], [raw])
    reconcile(entries, [raw])
    expect(parsed).toEqual([])
    reconcile(entries, [raw], { mayBeEdited: true })
    expect(parsed).toEqual(['a'])
    reconcile(entries, [new Model() as any])
    expect(parsed).toEqual(['a'])
  })
})
