import type { FunctionComponent } from 'react'
import type { ComponentType, DataBinding, Envelope } from '../../core/component'
import { ButtonCard } from './ButtonCard'
import { SandboxCard } from './SandboxCard'
import { BarCard, ValueCard } from './AtomicCards'
import { StackCard } from './StackCard'
import { CalendarCard } from './CalendarCard'
import { CountdownCard } from './CountdownCard'
import { ListCard } from './ListCard'
import { MetricCard } from './MetricCard'
import { ProgressCard } from './ProgressCard'
import { TableCard } from './TableCard'
import { TextCard } from './TextCard'
import type { CardRenderProps } from './types'

/**
 * 组件目录（规格 §5.3）：**编译期写死的表** —— 类型 → 渲染器 ＋ 用途 ＋ 信封 ＋ 编辑字段。
 * 它**不是插件系统**：这里有什么类型，是写代码的人决定的。
 *
 * 加一个类型要动的地方只有三处：
 *   1. `ComponentType` 里加名字（core/component.ts）
 *   2. 这里加一行 spec（渲染器 ＋ 字段 ＋ 取数方式）
 *   3. `createDefaultDefinition` 里加出厂值（core/component.ts）
 * 格子渲染器（ComponentPane）与编辑器都是**按这张表工作**的，不用改。
 */

/** 有卡片渲染器的类型（`pane` 是占位面板，不算）。 */
export type CardType = Exclude<ComponentType, 'pane'>

/** 这个组件期望取数给它什么形状。 */
export type Expects = 'number' | 'rows' | 'none'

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
  /** 取数给它什么形状（格子渲染器据此在渲染前拦一道"形状不对"） */
  expects: Expects
  /** 编辑器里这个类型专有的字段 */
  fields: FieldSpec[]
  /** 怎么把值摆出来 */
  render: FunctionComponent<CardRenderProps>
}

const NUMBER_BINDINGS: DataBinding['kind'][] = ['static', 'count', 'days-until', 'expr']

export const CATALOG: Record<CardType, ComponentTypeSpec> = {
  metric: {
    type: 'metric',
    title: '指标卡',
    purpose: '一个数字（+ 出处）',
    envelopes: ['panel'],
    editable: true,
    usesBinding: true,
    bindingKinds: NUMBER_BINDINGS,
    expects: 'number',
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
    bindingKinds: NUMBER_BINDINGS,
    expects: 'number',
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
    expects: 'number',
    fields: [
      { control: 'text', key: 'title', label: '标签名' },
      { control: 'text', key: 'label', label: '卡片上写什么' },
    ],
    render: CountdownCard,
  },

  list: {
    type: 'list',
    title: '列表',
    purpose: '本地表里挑几行（过滤 ＋ 排序 ＋ 条数）',
    envelopes: ['panel'],
    editable: true,
    usesBinding: true,
    bindingKinds: ['query'],
    expects: 'rows',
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
    type: 'table',
    title: '表格',
    purpose: '明细表：把查询回来的每一列都摆出来，点表头可临时排序',
    envelopes: ['panel'],
    editable: true,
    usesBinding: true,
    bindingKinds: ['query'],
    expects: 'rows',
    fields: [
      { control: 'text', key: 'title', label: '标签名' },
      { control: 'text', key: 'label', label: '表格上方写什么' },
      { control: 'text', key: 'emptyText', label: '没有数据时说什么', placeholder: '这里还没有数据。' },
    ],
    render: TableCard,
  },

  calendar: {
    type: 'calendar',
    title: '日历',
    purpose: '月视图：这个月有哪些事要交（按截止日开窗查询）',
    envelopes: ['panel'],
    editable: true,
    usesBinding: true,
    bindingKinds: ['query'],
    expects: 'rows',
    fields: [
      { control: 'text', key: 'title', label: '标签名' },
      { control: 'text', key: 'label', label: '卡片上写什么' },
      { control: 'number', key: 'maxPerDay', label: '每天最多显示几条', placeholder: '2' },
    ],
    render: CalendarCard,
  },

  sandbox: {
    type: 'sandbox',
    title: '沙箱组件',
    purpose: '你自己（或 AI）写的 HTML，跑在 iframe 沙箱里——读不到你的库',
    envelopes: ['panel'],
    editable: true,
    usesBinding: true,
    // 五种取数都允许：沙箱只是"把数据画出来"，画什么由它的 HTML 决定
    bindingKinds: ['static', 'count', 'days-until', 'expr', 'query'],
    expects: 'none',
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

  value: {
    type: 'value',
    title: '数字',
    purpose: '只显示一个数字（单位/小数位/字号/颜色可调）——复合卡片的基本零件',
    envelopes: ['panel'],
    editable: true,
    usesBinding: true,
    bindingKinds: NUMBER_BINDINGS,
    expects: 'number',
    fields: [
      { control: 'text', key: 'title', label: '标签名' },
      { control: 'number', key: 'digits', label: '小数位', placeholder: '0' },
      // 单位用「表达式」字段的 unit 也行，这里给个独立输入更方便
      { control: 'text', key: 'unit', label: '单位（如 天 / %）' },
    ],
    render: ValueCard,
  },

  bar: {
    type: 'bar',
    title: '进度条',
    purpose: '只画一条进度条（颜色/粗细/数值位置可调）——复合卡片的基本零件',
    envelopes: ['panel'],
    editable: true,
    usesBinding: true,
    bindingKinds: NUMBER_BINDINGS,
    expects: 'number',
    fields: [
      { control: 'text', key: 'title', label: '标签名' },
      { control: 'number', key: 'max', label: '满格是多少', placeholder: '100' },
    ],
    render: BarCard,
  },

  stack: {
    type: 'stack',
    title: '复合卡片',
    purpose: '一张卡里叠放多块（每块自己的取数）——P1 先只读，编辑器下一轮做',
    envelopes: ['panel'],
    // ⚠️ P1 先不可编辑：编辑器还不认识 children，硬走一遍会把子块清空
    editable: false,
    // 自己是**不取数**的：取数在每一块子组件上
    usesBinding: false,
    bindingKinds: [],
    expects: 'none',
    fields: [{ control: 'text', key: 'title', label: '标签名' }],
    render: StackCard,
  },

  button: {
    type: 'button',
    title: '按钮',
    purpose: '点一下触发一个预设动作（加待办 / 重读数据）',
    envelopes: ['panel'],
    editable: true,
    usesBinding: false,
    bindingKinds: [],
    expects: 'none',
    fields: [
      { control: 'text', key: 'title', label: '标签名' },
      { control: 'text', key: 'label', label: '按钮上写什么' },
      { control: 'select-action', key: 'action', label: '动作' },
    ],
    render: ButtonCard,
  },

  text: {
    type: 'text',
    title: '文本',
    purpose: '说明、链接、随手记（不取数）',
    envelopes: ['panel'],
    editable: true,
    usesBinding: false,
    bindingKinds: [],
    expects: 'none',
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