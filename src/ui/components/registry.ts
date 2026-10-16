import type { IDockviewReactProps } from 'dockview-react'
import type { ComponentType, Envelope, MetricProps } from '../../core/component'
import { PlaceholderPane } from '../panels/PlaceholderPane'
import { MetricPane } from './MetricPane'

/**
 * 组件目录（第 5 步）：**编译期写死的表** —— 类型 → 渲染器 ＋ 参数 ＋ 信封。
 *
 * 它**不是插件系统**（规格 §5.1/§5.3）：这里有什么类型，是写代码的人决定的。
 * 用户与 AI 能造的是第②③层（声明式 / HTML 沙箱），它们也必须落在这个目录里。
 *
 * 规矩（D-106）：每个类型都要声明支持哪些**信封**。
 * 现在是 `panel`；将来要上"条形态"，是新增一个渲染器，而不是改所有组件的接口。
 */
export type PaneRenderer = IDockviewReactProps['components'][string]

export type ComponentTypeSpec = {
  type: ComponentType
  /** 目录里显示的名字 */
  title: string
  /** 支持哪些信封（D-106） */
  envelopes: Envelope[]
  /** 能不能在「编辑组件」里改（占位面板不行——它还不是真组件） */
  editable: boolean
  /** 新加这个类型时的缺省参数 */
  defaultProps: Record<string, unknown>
  /** 格子里怎么渲染 */
  pane: PaneRenderer
}

export const CATALOG: Record<ComponentType, ComponentTypeSpec> = {
  pane: {
    type: 'pane',
    title: '占位面板',
    envelopes: ['panel'],
    editable: false,
    defaultProps: {},
    pane: PlaceholderPane,
  },
  metric: {
    type: 'metric',
    title: '指标卡',
    envelopes: ['panel'],
    editable: true,
    defaultProps: { label: '指标' } satisfies MetricProps as Record<string, unknown>,
    pane: MetricPane,
  },
}

/** dockview 只认"名字 → 渲染器"，这个名字就是组件类型；从目录派生，避免两处各写一份。 */
export const PANE_COMPONENTS: IDockviewReactProps['components'] = Object.fromEntries(
  Object.entries(CATALOG).map(([type, spec]) => [type, spec.pane]),
)

/** 校验布局/定义时要知道"哪些类型是认识的"。 */
export function knownComponentNames(): string[] {
  return Object.keys(CATALOG)
}

/** 能在编辑器里改的类型（占位面板不算）。 */
export function editableTypes(): ComponentType[] {
  return Object.values(CATALOG)
    .filter((spec) => spec.editable)
    .map((spec) => spec.type)
}
