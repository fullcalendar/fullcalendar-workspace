# Data lifecycle plan, narrow check

## 1. Projecting a settled rule onto unfetched dates — it does not

The first move matches. I ran the view slicers in Node against published 7.1.5 and the prototype. After June 1–3 succeeds with a daily rule, both `gotoDate` and the proposed `visibleRange` put July 1–3 in the store immediately. While July loads, the view gets all three with progressive rendering on and none with it off. After failure both show all three. On a move to June 3–5, only June 3 shows while waiting with progressive rendering off.

**The return trip differs.** Leave progressive rendering off. Fail July, fail August 1–3, then return to July 1–3 and hold the request. Both 7.1.5 and prototype navigation show zero. The prototype option path shows all three until an empty success clears them. Section 9 merges every expansion into the store. August's snapshot still contains July, and `CalendarStore.reduceEvents` reuses that snapshot while loading. Navigation prunes July.

**Change section 9 and step 0.** Keep edits and retained instances in the event store. For non-progressive loading, limit the previous snapshot's recurring projections from range sources to those touching the last settled view. Test the return trip above in both modes, through empty success and failure. Question 5 fairly describes the first move. Add the return trip and ask Adam explicitly if he accepts the earlier display instead. The 115 B alternative changes the first move too.

## 2. Letting navigation finish when a fetch throws — the departure holds

With monthly views and source A throwing from July onward, rollback tried July three times and stayed in June. Published 7.1.5 threw once and then ignored both `next()` and refetch because its drain flag stayed set. The proposed store reached July, August and September. Each call fetched B, showed B's event, left A installed with `isFetching: false` and `fetchRange: null`, called `loading(true)` and `loading(false)`, then threw the original error once. A recovered on explicit refetch. A throwing resource fetch likewise settled and kept the prior resources.

I also ran the mount-gated store with `update(props, true)` as in `Calendar.tsx`. Both sources settled before the throw. Retrying identical props on that store made no new request and commit flushed both loading callbacks. React can discard a failed render, so this guarantee is per drain.

Both stated limits reproduced. A late success hook threw before dispatch. A plugin throwing during `RECEIVE_RESOURCES` had no replacement error action. Each left its source fetching and loading on until refetch succeeded.

I checked store and slicer output, without a browser, a React renderer or new size measurements.
