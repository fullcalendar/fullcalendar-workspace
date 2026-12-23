## Blocker

None found.

## Should fix

### A former group header can scroll the virtualizer above the body

`useResourceTimelineScroll.ts:302–306,346–370`, `rows.ts:89`, `ResourceTimelineLayoutNormal.tsx:496–513`.

Use a 220 px body with virtualization, `resourceGroupField: 'building'`, and two buildings of five 39 px rooms each. Make the headers 199 px tall. After measuring the rooms, scroll to y = 5 and let scrolling end. Change `resourceColumns` to group by building, keeping the group cells 199 px tall.

The saved offset from A's bottom is 194. A's key now resolves to row 0. The old code used the whole span and requested 199 − 194 = 5. The new code uses the first room and requests 39 − 194 = −155. In Node the old projection mounted r0–r6. The new one mounted only r0–r2, ending at 119 px. Even at scrollTop 0 the viewport needs r3–r5 too. I confirmed the projection with copies of both revisions and the actual virtualizer. Persistence of the gap in a browser is a suspicion, especially if unchanged measurements trigger no further scroll.

When `rows[rowIndex].key !== entityId`, discard the header's bottom offset and target the first row's top. Use the same target for rendering and applying the scroll. Keep the first-row lookup for height callbacks.

### The late-column tests never enable virtualization

`group-column-heights.ts:17–32,330–358`, `ResourceTimelineLayoutNormal.tsx:433–437,492`, `virtual/virtualizer.ts:29–42`.

The first two variants omit `virtualization` and the third disables it. There is no true default in `premium-common/options.ts:448–459` or `resource-timeline/plugin.ts:16–25`. All take the disabled path, so removing the seed still renders every cell. Set `virtualization: true` in the fixed-height and auto cases. Also add a column while scrolled well below the first building, before scroll end records an anchor. Expect the visible building to mount without another scroll or resize.

### The scroll test skips every group position check

`group-column-heights.ts:90–106,295–302,326`, `spreadsheet/ResourceGroupCell.tsx:27–31,76–83`.

The content hook returns an empty div even for buildings. Every label reads as `''`, so the helper looks for building 0 at scrollTop 20000. No mounted rooms match. Moving every group cell to top 0 would still pass this check. Render `info.fieldValue` for groups and require each visible room to have a matching cell covering its lane. Overscan can legitimately mount cells with no mounted rooms.

## Nit

`group-column-heights.ts:272–288` checks ownership of spreadsheet cells only. Removing the lane from `aria.tsx:171` leaves unique, valid IDs and still passes. Check mounted resource lanes too, while keeping B01's offscreen owner limited to its group cell.

## Architecture

I'd keep the flat model. I found no mixed geometry reads, stale item indices, print clipping errors or changes to tree indentation and logical row numbering. The first forced scroll can still be NaN with a restored anchor and no previous maximum. That predates the switch and the viewport starts at zero.

One cost is the sum in `rows.ts:157–169`. With 50,000 rows under three nested cells that need no growth, it visits 150,000 row sizes per geometry pass. The tree could reuse child subtotals. I found no remaining caller of the deleted layouts.
