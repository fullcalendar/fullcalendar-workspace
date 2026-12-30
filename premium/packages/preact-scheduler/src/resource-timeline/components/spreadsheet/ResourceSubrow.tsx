import { joinClassNames } from '@fullcalendar/preact/public-api'
import { isArraysEqual, memoWithEquality, RefMap, setRef, useViewOptions, useAfterSize } from '@fullcalendar/preact/protected-api'
import classNames from '@fullcalendar/preact/protected-styles'
import { useRef, useState, type Ref } from 'react'
import { Resource } from '../../../resource/resource'
import { ResourceCell } from './ResourceCell'
import { ProcessedColSpec, getResourceFieldValue } from '../../col-options'

export interface ResourceSubrowProps {
  resource: Resource
  resourceFields: any
  colStartIndex: number
  colSpecs: ProcessedColSpec[] // starts at colStartIndex
  indent: number
  isExpanded: boolean
  hasChildren: boolean
  className?: string
  borderBottom: boolean | undefined
  borderStart: boolean

  // aria
  role?: string
  cellIdPrefix?: string
  cellRowIndex?: number
  inTreeGrid?: boolean

  // refs
  innerHeightRef?: Ref<number>

  // sizing
  colWidths: number[] | undefined
  indentWidth: number | undefined

  // positioning
  top?: number
  height?: number
}

/*
For screen-only
*/
export const ResourceSubrow = memoWithEquality(function ResourceSubrow(props: ResourceSubrowProps) {
  const options = useViewOptions()
  const { resource, resourceFields, colSpecs } = props

  // reports the tallest cell's inner height
  const reportedInnerHeightRef = useRef<number | null>(null)
  const scheduleInnerHeights = useAfterSize(() => {
    let max: number | null = null

    for (const innerHeight of innerHeightRefMap.current.values()) {
      if (max == null || innerHeight > max) {
        max = innerHeight
      }
    }

    if (reportedInnerHeightRef.current !== max) {
      reportedInnerHeightRef.current = max
      setRef(props.innerHeightRef, max)
    }
  })
  const [innerHeightRefMap] = useState(() => new RefMap<number, number>(scheduleInnerHeights))

  const colWidths = props.colWidths || []

  return (
    <div
      role={props.role as any} // !!!
      className={joinClassNames(
        options.resourceRowClass,
        props.className, // what for???
        classNames.flexRow,
        classNames.borderlessX,
        classNames.borderlessTop,
        !props.borderBottom && classNames.borderlessBottom,
      )}
      style={{
        top: props.top,
        height: props.height,
      }}
    >
      {mapRange(props.colStartIndex, colSpecs.length, (i) => {
        const colSpec = colSpecs[i]
        const fieldValue = getResourceFieldValue(colSpec, resource, resourceFields)

        return (
          <ResourceCell
            key={i} // eslint-disable-line react/no-array-index-key
            cellIdPrefix={props.cellIdPrefix}
            cellRowIndex={props.cellRowIndex}
            inTreeGrid={props.inTreeGrid}
            cellColIndex={props.cellIdPrefix ? i : undefined}
            colSpec={colSpec}
            resource={resource}
            fieldValue={fieldValue}
            indent={props.indent}
            hasChildren={props.hasChildren}
            isExpanded={props.isExpanded}
            innerHeightRef={innerHeightRefMap.createRef(i)}
            width={colWidths[i]}
            indentWidth={props.indentWidth}
            rowBorder={props.borderBottom ? joinClassNames(options.resourceRowClass) : classNames.borderlessBottom}
            borderStart={props.borderStart || Boolean(i)}
          />
        )
      })}
    </div>
  )
}, {
  colWidths: isArraysEqual,
})

// Utils
// -------------------------------------------------------------------------------------------------

function mapRange<Item>(start: number, end: number, func: (index: number) => Item): Item[] {
  const items: Item[] = []

  for (let i = start; i < end; i++) {
    items.push(func(i))
  }

  return items
}
