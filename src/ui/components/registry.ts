import type { FunctionComponent } from 'react'
import type { ComponentType, DataBinding, Envelope } from '../../core/component'
import { CountdownCard } from './CountdownCard'
import { MetricCard } from './MetricCard'
import { ProgressCard } from './ProgressCard'
import { TextCard } from './TextCard'
import type { CardRenderProps } from './types'

/**
 * 组件目录（规格 §5.3）：**编译期写死的表** —— 类型 → 渲染器 ＋ 用途 ＋ 信封 ＋ 编辑字段。
 * 它**不是插件系统**：这里有什么类型，是写代码的人决定的。
 *
 * 加一个类型要动的地方就在这一个文件里：
 *   1. `ComponentType` 里加名字（core/component.ts）
 *   2. 这里加一行 spec（渲染器 ＋ 字段 ＋ 能不能取数）
 *   3. `createDefaultDefinition` 里加出厂值（core/component.ts）
 * 格子渲染器（ComponentPane）与编辑器都是**按这张表工作**的，不用改。
 */

/** 有卡片渲染器的类型（`pane` 是占位面板，不算）。 */
export type CardType = Exclude<ComponentType, 'pane'>

/** 编辑器里一个字段长什么样。 */
export type FieldSpec =
  | { control: 'text'; key: FieldKey; label: string; placeholder?: string }
  | { control: 'long-text'; key: FieldKey; label: string; placeholder?: string }
  | { control: 'number'; key: FieldKey; label: string; placeholder?: string }
  | { control: 'date'; key: FieldKey; label: string; placeholder?: string }
  | { control: 'select-table'; key: FieldKey; label: string }
  | { control: 'select-kind'; key: FieldKey; label: string; allowed: DataBinding['kind'][] }

export type FieldKey =
  | 'title'
  | 'label'
  | 'text'
  | 'max'
  | 'unit'
  | 'source'
  | 'staticValue'
  | 'date'
  | 'table'
  | 'kind'

/** 每种取数方式要填哪些字段（编辑器按"类型字段 ＋ 这里的字段"拼表单）。 */
export const BINDING_FIELDS: Record<DataBinding['kind'], FieldSpec[]> = {
  static: [
    { control: 'number', key: 'staticValue', label: '数值' },
    { control: 'text', key: 'unit', label: '单位', placeholder: '个 / 条（可空）' },
  ],
  count: [{ control: 'select-table', key: 'table', label: '数哪张表' }],
  'days-until': [{ control: 'date', key: 'date', label: '哪一天', placeholder: '2026-12-26' }],
  expr: [
    {
      control: 'text',
      key: 'source',
      label: '表达式',
      placeholder: "days_between(now(), date('2026-12-26'))",
    },
    { control: 'text', key: 'unit', label: '单位', placeholder: '天 / %（可空）' },
  ],
}

export type ComponentTypeSpec = {
  type: CardType
  /** 目录里显示的名字 */
  title: string
  /** 一句话用途（新建时给人看） */
  purpose: string
  /** 支持哪些信封（D-106） */
  envelopes: Envelope[]
  /** 能不能在「编辑组件」里改 */
  editable: boolean
  /** 要不要取数（文本组件不用） */
  usesBinding: boolean
  /** 允许哪些取数方式（`usesBinding` 为 true 时才有意义） */
  bindingKinds: DataBinding['kind'][]
  /** 编辑器里这个类型专有的字段 */
  fields: FieldSpec[]
  /** 怎么把值摆出来 */
  render: FunctionComponent<CardRenderProps>
}

const ALL_BINDINGS: DataBinding['kind'][] = ['static', 'count', 'days-until', 'expr']

export const CATALOG: Record<CardType, ComponentTypeSpec> = {
  metric: {
    type: 'metric',
    title: '指标卡',
    purpose: '一个数字（+ 出处）',
    envelopes: ['panel'],
    editable: true,
    usesBinding: true,
    bindingKinds: ALL_BINDINGS,
    fields: [
      { control: 'text', key: 'title', label: '标签名' },
      { control: 'text', key: 'label', label: '卡片上写什么' },
    ],
    render: MetricCard,
  },

  progress: {
    type: 'progress',
    title: '进度',
    purpose: '目标进度、日期进度（带一条进度条）',
    envelopes: ['panel'],
    editable: true,
    usesBinding: true,
    bindingKinds: ALL_BINDINGS,
    fields: [
      { control: 'text', key: 'title', label: '标签名' },
      { control: 'text', key: 'label', label: '卡片上写什么' },
      { control: 'number', key: 'max', label: '分母（最大值）', placeholder: '100' },
    ],
    render: ProgressCard,
  },

  countdown: {
    type: 'countdown',
    title: '倒计时',
    purpose: '"距离某天还有 N 天"（会显示目标日期）',
    envelopes: ['panel'],
    editable: true,
    usesBinding: true,
    bindingKinds: ['days-until', 'expr'],
    fields: [
      { control: 'text', key: 'title', label: '标签名' },
      { control: 'text', key: 'label', label: '卡片上写什么' },
    ],
    render: CountdownCard,
  },

  text: {
    type: 'text',
    title: '文本',
    purpose: '说明、链接、随手记（不取数）',
    envelopes: ['panel'],
    editable: true,
    usesBinding: false,
    bindingKinds: [],
    fields: [
      { control: 'text', key: 'title', label: '标签名' },
      { control: 'long-text', key: 'text', label: '内容' },
    ],
    render: TextCard,
  },
}

/** 目录里的卡片类型（顺序 = 「＋ 新建」里的顺序）。 */
export const CARD_TYPES = Object.keys(CATALOG) as CardType[]

/**
 * 校验布局/定义时要知道"哪些是认识的名字"。
 * `pane` 也算：默认布局里的占位格子用的就是它（虽然它没有组件定义）。
 */
export function knownComponentNames(): string[] {
  return ['pane', ...CARD_TYPES]
}

/** 能在编辑器里改的类型。 */
export function editableTypes(): ComponentType[] {
  return CARD_TYPES.filter((type) => CATALOG[type].editable)
}
