import { expect, it } from 'vitest'
import { ScrollerSyncer } from '../../../preact/src/fullgrid/ScrollerSyncer'
import { Emitter } from '../../../preact/src/util/Emitter'

type Scroller = Parameters<ScrollerSyncer['handleChildren']>[0][number]

function pane() {
  const emitter: Scroller['listener']['emitter'] = new Emitter()
  return {
    x: 120,
    scrollTo({ x }: { x?: number }) {
      if (x != null) {
        this.x = x
      }
    },
    listener: { emitter },
    endScroll() {
      emitter.trigger('scrollEnd', true)
    },
  } as Scroller
}

it.each([true, false])('pairs start and end during a change of panes, master retained %s', (retain) => {
  const syncer = new ScrollerSyncer(true)
  const body = pane()
  const mirror = pane()
  const calls: string[] = []
  syncer.addScrollStartListener(() => calls.push('start'))
  syncer.addScrollEndListener(() => {
    expect(syncer.x).toBe(120)
    calls.push('end')
  })
  syncer.handleChildren([body, mirror])
  body.listener.emitter.trigger('scroll', true)
  if (!retain) {
    body.x = 0
  }
  const newPane = pane()
  newPane.x = 0
  syncer.handleChildren(retain ? [newPane, mirror, body] : [newPane, mirror])
  expect(newPane.x).toBe(120)
  expect(calls).toEqual(retain ? ['start'] : ['start', 'end'])
  body.endScroll()
  expect(calls).toEqual(['start', 'end'])
  syncer.destroy()
})
