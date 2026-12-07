import { guid } from './misc'

/*
Values reported through ref callbacks, by key (a measured height per seg, say): `createRef(key)` gives
the same callback for the key until the key is deleted. A value of null deletes the key, and its
callback, unless ignoreDeletes. `rev` changes with every change, so a component can re-render on it.

A callback whose key was deleted can report again, as when a React <Activity> shows a component again,
or Strict Mode replays its effects: its value is kept, and it becomes the key's callback again. A null
from a callback that's no longer the key's is ignored, because a newer callback owns the key. Otherwise
the reporter would delete the newer callback while moving to it, and get a new one every render
*/
export class RefMap<K, V> {
  public rev: string = ''
  public current = new Map<K, V>()
  private callbacks = new Map<K, (val: V | null) => void>

  constructor(
    public masterCallback?: (val: V, key: K, priorVal: V | null) => void,
    private ignoreDeletes = false
  ) {
  }

  createRef(key: K) {
    let refCallback = this.callbacks.get(key)

    if (!refCallback) {
      const newRefCallback = (val: V) => {
        if (this.callbacks.get(key) !== newRefCallback) {
          if (val === null) {
            return
          }
          this.callbacks.set(key, newRefCallback)
        }
        this.handleValue(val, key)
      }
      refCallback = newRefCallback
      this.callbacks.set(key, refCallback)
    }

    return refCallback
  }

  handleValue = (val: V, key: K) => { // bind in case users want to pass it around
    let { current, callbacks } = this
    let priorExists = current.has(key)
    let priorVal = priorExists ? current.get(key) : null
    let anyChange = false

    // null signals deletion
    if (val === null) {
      if (priorExists && !this.ignoreDeletes) {
        current.delete(key)
        callbacks.delete(key)
        anyChange = true
      }
    } else {
      anyChange = priorVal !== val
      current.set(key, val)
    }

    if (anyChange) {
      this.rev = guid()

      if (this.masterCallback) {
        this.masterCallback(val, key, priorVal)
      }
    }
  }
}
