import type { FunctionComponent } from 'react'
import type { ComponentType, DataBinding } from '../../core/component'
import {
  CARD_TYPES,
  CATALOG_DATA,
  NUMBER_BINDINGS,
} from '../../core/catalog'
import type { CardType, CatalogEntry, Expects } from '../../core/catalog'
import { BarCard, ValueCard } from './AtomicCards'
import { PieCard, RingCard } from './ChartCards'
import { ButtonCard } from './ButtonCard'
import { CalendarCard } from './CalendarCard'
import { CountdownCard } from './CountdownCard'
import { ListCard } from './ListCard'
import { MetricCard } from './MetricCard'
import { ProgressCard } from './ProgressCard'
import { SandboxCard } from './SandboxCard'
import { StackCard } from './StackCard'
import { TableCard } from './TableCard'
import { TextCard } from './TextCard'
import type { CardRenderProps } from './types'

/**
 * 组件目录（规格 §5.3）：**类型 → 怎么画 ＋ 编辑表单长什么样**。
 *
 * ⚠️ 这里**不再声明"有哪些类型"**——那份清单只有一处：`core/catalog.ts` 的 `CARD_TYPES`。
 * 以前"有哪些类型"散在四处（`ComponentType`、`ALL_COMPONENT_TYPES`、`CATALOG`、`STACK_LEAF_KINDS`），
 * 漏改过两次（AI 说明书、`STACK_LEAF_KINDS`），两次的症状都是"定义被静默跳过"。
 *
 * 现在加一种组件只需要：
 *   1. `core/catalog.ts` 的 `CARD_TYPES` 加一个名字 ＋ `CATALOG_DATA` 加一条数据；
 *   2. 这里 `UI` 表加一行（渲染器 ＋ 字段）——**漏了会编译不过**（`Record<CardType, …>`）；
 *   3. `core/component.ts` 的 `createDefaultDefinition` 加出厂值（漏了也会编译不过）。
 * 其余（AI 说明书、复合卡片子块清单、校验用的类型表）都从这两处派生。
 */

// 兼容旧的引用路径：这些名字仍然从 registry 导出（真正的定义在 core/catalog）
export type { CardType, CatalogEntry, Expects }

/** 编辑器里一个字段长什么样。 */
export type FieldSpec =
  | { control: 'text'; key: FieldKey; label: string; placeholder?: string }
  | { control: 'long-text'; key: FieldKey; label: string; placeholder?: string }
  | { control: 'number'; key: FieldKey; label: string; placeholder?: string }
  | { control: 'date'; key: FieldKey; label: string; placeholder?: string }
  | { control: 'select-table'; key: FieldKey; label: string }
  | { control: 'select-kind'; key: FieldKey; label: string; allowed: DataBinding['kind'][] }
  /** 列下拉框：选项来自 Rust 的 `table_schema`（当前表有哪些列） */
  | { control: 'select-column'; key: FieldKey; label: string; optional?: boolean }
  /** 过滤下拉框：选项来自 Rust 的 `table_schema`（这张表支持哪些命名过滤） */
  | { control: 'select-filter'; key: FieldKey; label: string }
  | { control: 'switch'; key: FieldKey; label: string }
  /** 通用下拉（外观那三个旋钮用） */
  | { control: 'select'; key: FieldKey; label: string; options: { value: string; label: string }[] }
  /** 动作下拉：选项来自 core 的 BUTTON_ACTIONS（动作是数据，不是任意代码） */
  | { control: 'select-action'; key: FieldKey; label: string }

/** 占比两端的过滤下拉（取值与 Rust 的 RowFilter 对应；组合是否合法由 core 校验） */
const RATIO_FILTERS = [
  { value: 'all', label: '全部' },
  { value: 'open', label: '未完成' },
  { value: 'done', label: '已完成' },
  { value: 'upcoming', label: '未开始' },
  { value: 'past', label: '已结束' },
]

export type FieldKey =
  | 'title'
  | 'label'
  | 'text'
  | 'max'
  | 'maxPerDay'
  | 'unit'
  | 'digits'
  | 'source'
  | 'staticValue'
  | 'date'
  | 'table'
  | 'kind'
  | 'filter'
  | 'orderBy'
  | 'descending'
  | 'limit'
  | 'rangeColumn'
  | 'groupColumn'
  | 'column'
  | 'ratioNumTable'
  | 'ratioNumFilter'
  | 'ratioDenTable'
  | 'ratioDenFilter'
  | 'action'
  | 'titleColumn'
  | 'metaColumn'
  | 'emptyText'
  | 'html'
  | 'css'
  // ── 外观（对所有卡片通用） ──
  | 'zoom'
  | 'align'
  | 'font'
  | 'background'
  | 'opacity'

/** 每种取数方式要填哪些字段（编辑器按"类型字段 ＋ 这里的字段"拼表单）。 */
export const BINDING_FIELDS: Record<DataBinding['kind'], FieldSpec[]> = {
  static: [
    { control: 'number', key: 'staticValue', label: '数值' },
    { control: 'text', key: 'unit', label: '单位', placeholder: '个 / 条（可空）' },
  ],
  count: [{ control: 'select-table', key: 'table', label: '数哪张表' }],
  // 求和：数哪张表、哪一列（只列数值列）、只看哪些
  sum: [
    { control: 'select-table', key: 'table', label: '哪张表' },
    { control: 'select-column', key: 'column', label: '哪一列（数值）' },
    { control: 'select-filter', key: 'filter', label: '只看哪些' },
  ],
  'days-until': [{ control: 'date', key: 'date', label: '哪一天', placeholder: '2026-12-26' }],
  // 占比：分子/分母各是一条"数行数"（数哪张表、只看哪些）
  ratio: [
    { control: 'select-table', key: 'ratioNumTable', label: '分子 · 数哪张表' },
    { control: 'select', key: 'ratioNumFilter', label: '分子 · 只看哪些', options: RATIO_FILTERS },
    { control: 'select-table', key: 'ratioDenTable', label: '分母 · 数哪张表' },
    { control: 'select', key: 'ratioDenFilter', label: '分母 · 只看哪些', options: RATIO_FILTERS },
  ],
  expr: [
    {
      control: 'text',
      key: 'source',
      label: '表达式',
      placeholder: "days_between(now(), date('2026-12-26'))",
    },
    { control: 'text', key: 'unit', label: '单位', placeholder: '天 / %（可空）' },
  ],
  query: [
    { control: 'select-table', key: 'table', label: '查哪张表' },
    { control: 'select-filter', key: 'filter', label: '只看哪些' },
    { control: 'select-column', key: 'orderBy', label: '按哪列排', optional: true },
    { control: 'switch', key: 'descending', label: '倒序（大的在前）' },
    { control: 'number', key: 'limit', label: '最多几行', placeholder: '20' },
    // 只有日历这类"按时间看一片"的组件用得上；其它组件留空即可（空 = 不开窗）
    { control: 'select-column', key: 'rangeColumn', label: '按哪列开时间窗', optional: true },
  ],
}

/** 目录里的一项 ＝ 数据描述（core）＋ 界面部分（渲染器与表单字段）。 */
export type ComponentTypeSpec = CatalogEntry & {
  /** 编辑器里这个类型专有的字段 */
  fields: FieldSpec[]
  /** 怎么把值摆出来 */
  render: FunctionComponent<CardRenderProps>
}

/**
 * 每种类型的**界面部分**。
 *
 * `Record<CardType, …>` 是刻意的：少写一种类型**编译期就报错**，
 * 不会再出现"加了类型但目录里没有渲染器"这种运行时才发现的漏。
 */
const UI: Record<CardType, { fields: FieldSpec[]; render: FunctionComponent<CardRenderProps> }> = {
  metric: {
    fields: [
      { control: 'text', key: 'title', label: '标签名' },
      { control: 'text', key: 'label', label: '卡片上写什么' },
    ],
    render: MetricCard,
  },

  progress: {
    fields: [
      { control: 'text', key: 'title', label: '标签名' },
      { control: 'text', key: 'label', label: '卡片上写什么' },
      { control: 'number', key: 'max', label: '分母（最大值）', placeholder: '100' },
    ],
    render: ProgressCard,
  },

  countdown: {
    fields: [
      { control: 'text', key: 'title', label: '标签名' },
      { control: 'text', key: 'label', label: '卡片上写什么' },
    ],
    render: CountdownCard,
  },

  list: {
    fields: [
      { control: 'text', key: 'title', label: '标签名' },
      { control: 'text', key: 'label', label: '列表上方写什么' },
      { control: 'select-column', key: 'titleColumn', label: '主文字取哪列', optional: true },
      { control: 'select-column', key: 'metaColumn', label: '副文字取哪列', optional: true },
      { control: 'text', key: 'emptyText', label: '没有数据时说什么', placeholder: '还没有待办。' },
    ],
    render: ListCard,
  },

  table: {
    fields: [
      { control: 'text', key: 'title', label: '标签名' },
      { control: 'text', key: 'label', label: '表格上方写什么' },
      { control: 'text', key: 'emptyText', label: '没有数据时说什么', placeholder: '这里还没有数据。' },
    ],
    render: TableCard,
  },

  calendar: {
    fields: [
      { control: 'text', key: 'title', label: '标签名' },
      { control: 'text', key: 'label', label: '卡片上写什么' },
      { control: 'number', key: 'maxPerDay', label: '每天最多显示几条', placeholder: '2' },
    ],
    render: CalendarCard,
  },

  value: {
    fields: [
      { control: 'text', key: 'title', label: '标签名' },
      { control: 'number', key: 'digits', label: '小数位', placeholder: '0' },
      { control: 'text', key: 'unit', label: '单位（如 天 / %）' },
    ],
    render: ValueCard,
  },

  bar: {
    fields: [
      { control: 'text', key: 'title', label: '标签名' },
      { control: 'number', key: 'max', label: '满格是多少', placeholder: '100' },
    ],
    render: BarCard,
  },

  sandbox: {
    fields: [
      { control: 'text', key: 'title', label: '标签名' },
      { control: 'long-text', key: 'html', label: 'HTML（正文）', placeholder: '<p>你好</p>' },
      {
        control: 'long-text',
        key: 'css',
        label: 'CSS（可选，令牌变量可用：var(--gb-ink) 等）',
        placeholder: 'p { color: var(--gb-accent); }',
      },
    ],
    render: SandboxCard,
  },

  // 复合卡片有自己的编辑器（StackEditor），这里只留标签名
  ring: {
    fields: [
      { control: 'text', key: 'title', label: '标签名' },
      { control: 'number', key: 'max', label: '满格是多少', placeholder: '100' },
      { control: 'text', key: 'unit', label: '环心里那个数字的单位', placeholder: '%' },
    ],
    render: RingCard,
  },

  pie: {
    fields: [
      { control: 'text', key: 'title', label: '标签名' },
      { control: 'select-column', key: 'groupColumn', label: '按哪列分类', optional: true },
    ],
    render: PieCard,
  },

  stack: {
    fields: [{ control: 'text', key: 'title', label: '标签名' }],
    render: StackCard,
  },

  button: {
    fields: [
      { control: 'text', key: 'title', label: '标签名' },
      { control: 'text', key: 'label', label: '按钮上写什么' },
      { control: 'select-action', key: 'action', label: '动作' },
    ],
    render: ButtonCard,
  },

  text: {
    fields: [
      { control: 'text', key: 'title', label: '标签名' },
      { control: 'long-text', key: 'text', label: '内容' },
    ],
    render: TextCard,
  },
}

/** 目录：数据（core/catalog）＋ 界面（上面那张 UI 表）合成。 */
export const CATALOG: Record<CardType, ComponentTypeSpec> = Object.fromEntries(
  CARD_TYPES.map((type) => [type, { ...CATALOG_DATA[type], ...UI[type] }]),
) as Record<CardType, ComponentTypeSpec>

export { CARD_TYPES, NUMBER_BINDINGS }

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