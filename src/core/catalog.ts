/**
 * **组件目录的"数据部分"**（唯一来源）。
 *
 * M6′ 收尾（D-157）：内置组件**只剩三种**——
 *   · `sandbox`：HTML 沙箱卡片（**主力**：任何界面都靠 AI/你自己写 HTML）
 *   · `stack`  ：复合卡片（把几块摆在一张卡里）
 *   · `text`   ：文本（标注/说明，不取数）
 *
 * 为什么删掉其余十一种（指标/进度/倒计时/列表/表格/日历/按钮/数字/进度条/圆环/饼图）：
 * 它们都是"把某几种展示固定下来"的成品，而沙箱卡片能做到同样的事、且不受我们预设的限制。
 * 保留一堆成品组件＝同时维护两套模型（声明式 vs HTML），改一处要动两处。
 *
 * 这个文件**只放数据与类型**，不 import React、不 import 渲染器（core 层是纯的，规格 §4）。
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

/** 五种取数全都要的场合（沙箱：它自己决定画什么）。 */
const ALL_BINDINGS: DataBinding['kind'][] = [
  'static',
  'count',
  'sum',
  'ratio',
  'days-until',
  'expr',
  'query',
]

/**
 * **卡片类型的唯一清单**（`pane` 不在这里——它是默认布局的占位格子，没有组件定义）。
 * 顺序＝「＋ 新建」里显示的顺序。
 */
export const CARD_TYPES = ['sandbox', 'stack', 'text'] as const

export type CardType = (typeof CARD_TYPES)[number]

export const CATALOG_DATA: Record<CardType, CatalogEntry> = {
  sandbox: {
    type: 'sandbox',
    title: 'HTML 卡片',
    purpose: '任意 HTML/CSS/JS，跑在沙箱里——卡片的主力形态（能自己查库、画任何图）',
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
    purpose: '一张卡里叠放多块（每块可以是文本/HTML）',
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

  text: {
    type: 'text',
    title: '文本',
    purpose: '说明、标注、随手记（不取数）',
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
