import type { IDockviewPanelProps } from 'dockview-react'
import type { PaneParams } from '../../core/layout'
import { useInstanceStore } from '../state'
import './PlaceholderPane.css'

/**
 * 占位面板：默认布局里的空格子（今天 / 看板 / 清单 / 功能·AI）。
 *
 * 它是 M0–M2 就有的东西，作用是**证明布局树能建起来**：分格、拖拽、叠标签、持久化。
 * 所以它天生**没有组件定义**——不是坏了。
 *
 * 但以前这里只显示"面板 id：board"，第一次看到会以为出了故障（作者就问过）。
 * 现在改成：说清"这是个空格子"＋"下一步该点哪里"。
 */
export function PlaceholderPane(props: IDockviewPanelProps<PaneParams>) {
  const note = props.params?.note
  // 卡片库里有多少张卡：有卡就提示"去库里挑"，没卡就提示"新建一张"
  const libraryCount = useInstanceStore((state) => Object.keys(state.definitions).length)

  return (
    <section className="pane">
      {note !== undefined && note !== '' && <p className="pane__note">{note}</p>}
      <p className="pane__lead">这个格子还是空的</p>
      <p className="pane__hint">
        {libraryCount > 0
          ? `库里已经有 ${libraryCount} 张卡：点左栏「库 · 卡片库」放一张进来。`
          : '点左栏「＋ 新建卡片」放一张进来。'}
      </p>
      <p className="pane__id">格子 id：{props.api.id}</p>
    </section>
  )
}
