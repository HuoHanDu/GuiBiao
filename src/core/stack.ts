/**
 * **复合卡片**（M6′ P1）：一张卡里叠放多个子组件。
 *
 * 为什么另起一个模块：这一层的"难"不在渲染，而在**数据形状**——
 * 一张卡里可以有任意多块东西，每块有自己的位置、大小、参数、取数。
 * 这个形状一旦定错，后面编辑器、同步、AI 生成全都要跟着返工。
 *
 * 三个刻意的决定：
 *  1. **坐标用百分比（0–100）**，不用像素。卡片大小随窗口变，百分比才能自适应；
 *     换算成像素是渲染时的最后一件事。
 *  2. **每个子块有自己的 `data`**。所以"多个平台的用量"＝多个子块各自一条取数，
 *     而不是一个子块里塞一堆值。
 *  3. **子块的 `kind` 复用现有卡片类型**（文本/指标/进度/列表/沙箱…）。
 *     这样不用重写十个渲染器——它们本来就是 `({definition, values}) => JSX` 的纯函数。
 */

import { STACKABLE_TYPES } from './catalog'
import type { CardType } from './catalog'
import type { ComponentDefinition, DataBinding } from './component'

/** 子块在一张卡里的位置与大小（百分比，0–100）。 */
export type StackBox = {
  x: number
  y: number
  w: number
  h: number
}

/** 能放进复合卡片的子组件类型（先复用现有卡片；`stack` 自己先不嵌套，见 §12 Q19）。 */
/**
 * 能放进复合卡片的子组件类型。
 *
 * **从 `catalog.ts` 的 `stackable` 派生**——这里不再手写一份清单：
 * 之前漏改过一次（加了 value/bar 却没加到这里），症状是"定义被静默跳过、
 * 界面显示'这个格子还没有组件定义'"，查起来很费劲。
 */
export const STACK_LEAF_KINDS = STACKABLE_TYPES

/** 子块能用的类型（就是把"自己"排除掉的那一份卡片类型） */
export type StackLeafKind = Exclude<CardType, 'stack'>

/**
 * 块级外观：**这一块所占区域的背景与透明度**（作者要的第二级）。
 *
 * 和卡片级的 `definition.style` 是两件事：
 *   · 卡片级：整张卡的外壳（`definition.style`）
 *   · 块级：复合卡片里**某一块自己的那块矩形**（`child.style`）
 * 背景值用语义名（paper/sunken/accent-soft）而不是十六进制——令牌是明暗两套的。
 */
export type StackChildStyle = {
  /** 'none' | 'paper' | 'sunken' | 'accent-soft' */
  background?: string
  /** '1' | '0.85' | '0.6' | '0.35' */
  opacity?: string
}

export type StackChild = {
  /** 在**这张卡内部**唯一（不是全局 id） */
  id: string
  kind: StackLeafKind
  box: StackBox
  /** 这一块自己的参数（形状与对应卡片类型的 props 一致） */
  props: Record<string, unknown>
  /** 这一块自己的取数声明（可以空） */
  data: DataBinding[]
  /** 这一块所占区域的背景与透明度（可以没有） */
  style?: StackChildStyle
}

/** 块级背景允许的取值（与卡片级共用同一套语义名）。 */
export const STACK_BACKGROUNDS = ['none', 'paper', 'sunken', 'accent-soft'] as const
/** 块级透明度允许的取值。 */
export const STACK_OPACITIES = ['1', '0.85', '0.6', '0.35'] as const

export type StackProps = {
  children: StackChild[]
}

/** 一张卡最多放多少块：多了既不好排，也没法一眼看全。 */
export const STACK_MAX_CHILDREN = 20

/** 子块最小尺寸（百分比）：再小就点不着了。 */
export const STACK_MIN_SIZE = 4

export type StackFailure =
  | 'not-array'
  | 'too-many'
  | 'bad-child'
  | 'bad-box'
  | 'bad-kind'

export const STACK_FAILURE_TEXT: Record<StackFailure, string> = {
  'not-array': '复合卡片的 children 必须是数组',
  'too-many': `一张卡最多 ${STACK_MAX_CHILDREN} 块（太多了排不开也看不清）`,
  'bad-child': '有一块子组件写得不对（缺 id / props 不是对象）',
  'bad-box': '有一块的位置或大小不合法（x/y/w/h 要落在 0–100 之间）',
  'bad-kind': '有一块的类型不在可用的子组件里',
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function clamp(value: number, low: number, high: number): number {
  return Math.min(high, Math.max(low, value))
}

/**
 * 校验并**规范化**子块列表。
 *
 * "规范化"的意思是：越界的几何会被收进合法范围（而不是整份拒绝）——
 * 拖动时难免会算出 -0.4% 这种值，把它夹到 0 比让用户重来更合理。
 * 但结构性错误（比如 kind 不认识）必须整份拒绝：那说明定义本身坏了。
 */
export function parseStackChildren(
  raw: unknown,
  knownKinds: readonly string[] = STACK_LEAF_KINDS,
): { ok: true; children: StackChild[] } | { ok: false; reason: StackFailure } {
  if (!Array.isArray(raw)) return { ok: false, reason: 'not-array' }
  if (raw.length > STACK_MAX_CHILDREN) return { ok: false, reason: 'too-many' }

  const children: StackChild[] = []
  const seen = new Set<string>()

  for (const item of raw) {
    if (!isObject(item)) return { ok: false, reason: 'bad-child' }

    const id = typeof item.id === 'string' ? item.id.trim() : ''
    if (id === '' || seen.has(id)) return { ok: false, reason: 'bad-child' }
    seen.add(id)

    const kind = item.kind
    if (typeof kind !== 'string' || !knownKinds.includes(kind)) {
      return { ok: false, reason: 'bad-kind' }
    }

    const box = item.box
    if (!isObject(box)) return { ok: false, reason: 'bad-box' }
    const numbers = ['x', 'y', 'w', 'h'].map((key) => box[key])
    if (numbers.some((value) => typeof value !== 'number' || Number.isNaN(value))) {
      return { ok: false, reason: 'bad-box' }
    }
    const [x, y, w, h] = numbers as number[]

    const props = isObject(item.props) ? item.props : {}
    const data = Array.isArray(item.data) ? (item.data as DataBinding[]) : []

    // 块级外观：只认白名单里的取值，写得不对就当没写（不让脏值进库）
    const style: StackChildStyle = {}
    if (isObject(item.style)) {
      const background = item.style.background
      if (typeof background === 'string' && STACK_BACKGROUNDS.includes(background as never)) {
        style.background = background
      }
      const opacity = item.style.opacity
      if (typeof opacity === 'string' && STACK_OPACITIES.includes(opacity as never)) {
        style.opacity = opacity
      }
    }

    const width = clamp(w, STACK_MIN_SIZE, 100)
    const height = clamp(h, STACK_MIN_SIZE, 100)
    children.push({
      id,
      kind: kind as StackLeafKind,
      box: {
        x: clamp(x, 0, 100 - width),
        y: clamp(y, 0, 100 - height),
        w: width,
        h: height,
      },
      props,
      data,
      ...(Object.keys(style).length > 0 ? { style } : {}),
    })
  }

  return { ok: true, children }
}

/** 造一块子组件（编辑器"加一块"时用；id 由调用方给，保证卡内唯一）。 */
export function createStackChild(
  kind: StackLeafKind,
  id: string,
  box: StackBox = { x: 4, y: 4, w: 92, h: 24 },
): StackChild {
  return { id, kind, box, props: {}, data: [] }
}

/**
 * 子块 → 一份"假装是独立卡片"的定义。
 *
 * 渲染时直接把它喂给目录里的渲染器（`CATALOG[kind].render`）——这是 P1 能这么省事的全部原因。
 * id 用 `父id/子id` 拼，只为日志和调试好认，不参与存储。
 */
export function childAsDefinition(parentId: string, child: StackChild): ComponentDefinition {
  return {
    id: `${parentId}/${child.id}`,
    type: child.kind,
    ...(typeof child.props.label === 'string' ? { title: child.props.label } : {}),
    props: child.props,
    data: child.data,
    version: 1,
  }
}
