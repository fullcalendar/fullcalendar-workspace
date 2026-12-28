import { joinClassNames } from '../../util/html'
import { memo } from 'react'
import { useViewOptions } from '../../context/useGranularContexts'
import { RowConfig } from '../../day-table/header-tier'
import { DayGridHeaderCell } from './DayGridHeaderCell'
import classNames from '../../styles.module.css'

export interface DayGridHeaderRowProps<BaseRenderProps, RenderProps> extends RowConfig<BaseRenderProps, RenderProps> {
  cellIsNarrow: boolean
  cellIsMicro: boolean
  className?: string
  colWidth?: number
  viewportWidth?: number
  role?: string
  rowLevel: number // 0 is closest to body, higher-up is ++
  borderBottom?: boolean
}

function DayGridHeaderRowImpl<
  BaseRenderProps extends { isDisabled: boolean },
  RenderProps extends { text: string, isDisabled: boolean },
>(props: DayGridHeaderRowProps<BaseRenderProps, RenderProps>) {
  const options = useViewOptions()

  return (
    <div
      role={props.role as any /* !!! */}
      className={joinClassNames(
        options.dayHeaderRowClass,
        props.className,
        classNames.flexRow,
        classNames.contentBox,
        classNames.borderlessX,
        classNames.borderlessTop,
        !props.borderBottom && classNames.borderlessBottom,
      )}
    >
      {props.dataConfigs.map((dataConfig, cellI) => (
        <DayGridHeaderCell
          key={dataConfig.key}
          renderConfig={props.renderConfig}
          dataConfig={dataConfig}
          borderStart={Boolean(cellI)}
          colWidth={props.colWidth}
          viewportWidth={props.viewportWidth}
          cellIsNarrow={props.cellIsNarrow}
          cellIsMicro={props.cellIsMicro}
          rowLevel={props.rowLevel}
        />
      ))}
    </div>
  )
}

export const DayGridHeaderRow = memo(DayGridHeaderRowImpl) as unknown as typeof DayGridHeaderRowImpl
