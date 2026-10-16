import type { IDockviewPanelProps } from 'dockview-react'
import type { PaneParams } from '../../core/layout'
import './PlaceholderPane.css'

/**
 * 占位面板：第 3 步只证明"格子能拖、能叠、能换位置"。
 * 真正的组件（指标卡 / 列表 / 日历…）在第 5 步按目录注册进来。
 */
export function PlaceholderPane(props: IDockviewPanelProps<PaneParams>) {
  const note = props.params?.note
  return (
    <section className="pane">
      <p className="pane__note">{note}</p>
      <p className="pane__id">面板 id：{props.api.id}</p>
    </section>
  )
}
