import { joinClassNames } from '@fullcalendar/preact/public-api'
import { BaseComponent, ElementDragging, PointerDragEvent, setRef, computeElIsRtl } from '@fullcalendar/preact/protected-api'
import classNames from '@fullcalendar/preact/protected-styles'
import { type ReactNode, type Ref, createRef } from 'react'
import { DimConfig, resizeDimConfig, serializeDimConfig } from '@full-ui/headless-grid'

export interface ResizableTwoColProps {
  className?: string
  startContent: ReactNode
  startClassName?: string
  endContent: ReactNode
  endClassName?: string
  elRef?: Ref<HTMLDivElement>

  initialStartWidthConfig: DimConfig
  resizedWidthConfigRef?: Ref<DimConfig> // fires after drag end
}

interface ResizableTwoColState {
  widthOverride: DimConfig
}

export class ResizableTwoCol extends BaseComponent<ResizableTwoColProps, ResizableTwoColState> {
  state = {} as ResizableTwoColState

  // ref
  rootEl: null | HTMLDivElement = null
  startElRef = createRef<HTMLDivElement>()
  resizerElRef = createRef<HTMLDivElement>()

  // internal
  widthConfig: DimConfig
  resizerDragging: ElementDragging

  render() {
    const { props, state, context } = this
    const { options } = context

    const widthConfig = this.widthConfig = state.widthOverride || props.initialStartWidthConfig

    return (
      <div
        ref={this.handleRootEl}
        className={joinClassNames(props.className, classNames.flexRow)}
      >
        <div
          className={props.startClassName}
          style={{
            width: serializeDimConfig(widthConfig),
          }}
          ref={this.startElRef}
        >
          {props.startContent}
        </div>
        <div
          className={joinClassNames(
            options.resourceColumnDividerClass,
            classNames.rel, // for hitX
          )}
          // TODO: make a className somehow?...
          // TODO: what if not resizable?
          style={{ cursor: 'col-resize' }}
          ref={this.resizerElRef}
        >
          <div className={joinClassNames(classNames.hitXSkinny, classNames.z1)} />
        </div>
        <div className={joinClassNames(props.endClassName, classNames.liquid)}>
          {props.endContent}
        </div>
      </div>
    )
  }

  handleRootEl = (el: HTMLDivElement | null) => {
    this.rootEl = el

    if (this.props.elRef) {
      setRef(this.props.elRef, el)
    }
  }

  componentDidMount() {
    const ElementDraggingImpl = this.context.pluginHooks.elementDraggingImpl

    if (ElementDraggingImpl) {
      const resizerEl = this.resizerElRef.current
      const dragging = this.resizerDragging = new ElementDraggingImpl(resizerEl)

      let isRtl = false
      let viewWidth = 0
      let origWidth = 0
      let origWidthConfig: DimConfig
      let newWidthConfig: DimConfig | undefined

      dragging.emitter.on('dragstart', () => {
        isRtl = computeElIsRtl(resizerEl)
        viewWidth = this.rootEl.getBoundingClientRect().width
        origWidth = this.startElRef.current.getBoundingClientRect().width
        origWidthConfig = this.widthConfig
        newWidthConfig = undefined

        dragging.setAutoScrollEnabled(false) // because gets weird with auto-scrolling time area
      })

      dragging.emitter.on('dragmove', (pev: PointerDragEvent) => {
        const newWidth = Math.min(
          origWidth + pev.deltaX * (isRtl ? -1 : 1),
          viewWidth,
        )
        newWidthConfig = resizeDimConfig(origWidthConfig, newWidth, viewWidth)

        this.setState({
          widthOverride: newWidthConfig,
        })
      })

      dragging.emitter.on('dragend', () => {
        if (newWidthConfig) {
          setRef(this.props.resizedWidthConfigRef, newWidthConfig)
        }
      })
    }
  }

  componentWillUnmount() {
    if (this.resizerDragging) {
      this.resizerDragging.destroy()
    }
  }
}
