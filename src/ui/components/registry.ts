import type { FunctionComponent } from 'react'
import type { ComponentType, DataBinding } from '../../core/component'
import { CARD_TYPES, CATALOG_DATA } from '../../core/catalog'
import type { CardType, CatalogEntry, Expects } from '../../core/catalog'
import { SandboxCard } from './SandboxCard'
import { StackCard } from './StackCard'
import { TextCard } from './TextCard'
import type { CardRenderProps } from './types'

/**
 * 组件目录（规格 §5.3）：**类型 → 怎么画 ＋ 编辑表单长什么样**。
 *
 * ⚠️ 这里**不再声明"有哪些类型"**——那份清单只有一处：`core/catalog.ts` 的 `CARD_TYPES`。
 * M6′ 收尾（D-157）后只剩三种：`sandbox`（主力）、`stack`（复合）、`text`（标注）。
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
  /** 通用下拉（外观旋钮用） */
  | { control: 'select'; key: FieldKey; label: string; options: { value: string; label: string }[] }

export type FieldKey =
  | 'title'
  | 'label'
  | 'text'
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
  | 'html'
  | 'css'
  // ── 外观（对所有卡片通用） ──
  | 'zoom'
  | 'align'
  | 'font'
  | 'background'
  | 'opacity'

/** 占比两端过滤下拉的选项（取值与 Rust 的 RowFilter 对应；组合是否合法由 core 校验）。 */
const RATIO_FILTERS = [
  { value: 'all', label: '全部' },
  { value: 'open', label: '未完成' },
  { value: 'done', label: '已完成' },
  { value: 'upcoming', label: '未开始' },
  { value: 'past', label: '已结束' },
]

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
  // 占比：分子/分母各是一条"数行数"
  ratio: [
    { control: 'select-table', key: 'ratioNumTable', label: '分子 · 数哪张表' },
    { control: 'select', key: 'ratioNumFilter', label: '分子 · 只看哪些', options: RATIO_FILTERS },
    { control: 'select-table', key: 'ratioDenTable', label: '分母 · 数哪张表' },
    { control: 'select', key: 'ratioDenFilter', label: '分母 · 只看哪些', options: RATIO_FILTERS },
  ],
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
  query: [
    { control: 'select-table', key: 'table', label: '查哪张表' },
    { control: 'select-filter', key: 'filter', label: '只看哪些' },
    { control: 'select-column', key: 'orderBy', label: '按哪列排', optional: true },
    { control: 'switch', key: 'descending', label: '倒序（大的在前）' },
    { control: 'number', key: 'limit', label: '最多几行', placeholder: '20' },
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
 * `Record<CardType, …>` 是刻意的：少写一种类型**编译期就报错**。
 */
const UI: Record<CardType, { fields: FieldSpec[]; render: FunctionComponent<CardRenderProps> }> = {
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
  stack: {
    fields: [{ control: 'text', key: 'title', label: '标签名' }],
    render: StackCard,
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

export { CARD_TYPES }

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
