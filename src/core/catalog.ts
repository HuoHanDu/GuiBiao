/**
 * **组件目录的"数据部分"**（唯一来源）。
 *
 * 为什么要有这个文件：以前"有哪些组件类型"这件事散在四处——
 *   `ComponentType` 联合、`ALL_COMPONENT_TYPES`、`CATALOG`、`STACK_LEAF_KINDS`。
 * 每加一种组件都要记得改每一处，而这个项目已经**漏改过两次**
 * （一次是 AI 说明书、一次是 `STACK_LEAF_KINDS`，两次都表现为"定义被静默跳过"）。
 *
 * 现在规则很简单：**类型清单只写在这里**（`CARD_TYPES` ＋ `CATALOG_DATA`），
 * 其它地方一律从它派生：
 *   · `core/component.ts` 的 `ComponentType` / `ALL_COMPONENT_TYPES`
 *   · `core/stack.ts` 的 `STACK_LEAF_KINDS`（哪些能当复合卡片的子块）
 *   · `ui/components/registry.ts` 的 `CATALOG`（这里的数据 ＋ 渲染器/表单字段）
 *   · `data/ai.ts` 里给模型的类型清单
 *
 * 这个文件**只放数据与类型**，不 import React、不 import 渲染器——
 * 因为 `core` 这一层是纯的（规格 §4）。渲染器与表单字段属于界面层。
 */

import type { DataBinding, Envelope } from './component'

/** 这个组件期望取数给它什么形状。 */
export type Expects = 'number' | 'rows' | 'none'

/** 一种组件类型的"数据描述"（不含怎么画、怎么编）。 */
export type CatalogEntry = {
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
  /** 能不能作为**复合卡片的子块**（`stack` 自己不能嵌套，见 §12 Q19） */
  stackable: boolean
}

/** 只取数字的几种声明（指标/进度/数字/进度条都用它）。 */
export const NUMBER_BINDINGS: DataBinding['kind'][] = ['static', 'count', 'days-until', 'expr']

/** 五种取数全都要的场合（沙箱：它自己决定画什么）。 */
const ALL_BINDINGS: DataBinding['kind'][] = [
  'static',
  'count',
  'days-until',
  'expr',
  'query',
]

/**
 * **卡片类型的唯一清单**（`pane` 不在这里——它是默认布局的占位格子，没有组件定义）。
 * 顺序＝「＋ 新建」里显示的顺序。
 */
export const CARD_TYPES = [
  'metric',
  'progress',
  'countdown',
  'list',
  'table',
  'calendar',
  // M6′ 原子件：复合卡片主要用这两个拼
  'value',
  'bar',
  // M6′ 图表件
  'ring',
  'pie',
  // M4′ 沙箱：自己写的 HTML
  'sandbox',
  // M6′ 复合卡片
  'stack',
  'button',
  'text',
] as const

export type CardType = (typeof CARD_TYPES)[number]

export const CATALOG_DATA: Record<CardType, CatalogEntry> = {
  metric: {
    type: 'metric',
    title: '指标卡',
    purpose: '一个数字（+ 出处）',
    envelopes: ['panel'],
    editable: true,
    usesBinding: true,
    bindingKinds: NUMBER_BINDINGS,
    expects: 'number',
    stackable: true,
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
    stackable: true,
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
    stackable: true,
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
    stackable: true,
  },

  table: {
    type: 'table',
    title: '表格',
    purpose: '明细表：把每一列都摆出来，点表头可临时排序',
    envelopes: ['panel'],
    editable: true,
    usesBinding: true,
    bindingKinds: ['query'],
    expects: 'rows',
    stackable: true,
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
    stackable: true,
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
    stackable: true,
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
    stackable: true,
  },

  ring: {
    type: 'ring',
    title: '圆环进度',
    purpose: '一个圆环：进度一目了然（可以用在复合卡片里当"用量环"）',
    envelopes: ['panel'],
    editable: true,
    usesBinding: true,
    bindingKinds: NUMBER_BINDINGS,
    expects: 'number',
    stackable: true,
  },

  pie: {
    type: 'pie',
    title: '饼图',
    purpose: '把一行行数据按某列聚成几块，看分布（比如按优先级）',
    envelopes: ['panel'],
    editable: true,
    usesBinding: true,
    bindingKinds: ['query'],
    expects: 'rows',
    stackable: true,
  },

  sandbox: {
    type: 'sandbox',
    title: '沙箱组件',
    purpose: '你自己（或 AI）写的 HTML，跑在 iframe 沙箱里——读不到你的库',
    envelopes: ['panel'],
    editable: true,
    usesBinding: true,
    bindingKinds: ALL_BINDINGS,
    expects: 'none',
    stackable: true,
  },

  stack: {
    type: 'stack',
    title: '复合卡片',
    purpose: '一张卡里叠放多块（每块自己的取数）',
    envelopes: ['panel'],
    // 它有自己的编辑器（StackEditor），不走通用表单
    editable: false,
    // 自己**不取数**：取数在每一块子组件上
    usesBinding: false,
    bindingKinds: [],
    expects: 'none',
    // 先不允许嵌套（§12 Q19：等编辑器稳了再说）
    stackable: false,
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
    stackable: true,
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
    stackable: true,
  },
}

/** 能当复合卡片子块的类型（从同一份数据派生，**不再手抄**）。 */
export const STACKABLE_TYPES: CardType[] = CARD_TYPES.filter(
  (type) => CATALOG_DATA[type].stackable,
)
