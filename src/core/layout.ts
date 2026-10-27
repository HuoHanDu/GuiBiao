/**
 * 默认工作区的**数据**描述（第 3 步）。
 *
 * 纯 TypeScript：不 import React / Tauri / SQLite（CONTEXT.md 的分层判据）。
 * 布局是"一份数据"，不是一堆 if/else —— 这里是它的出厂默认值；
 * 第 4 步会把它交给数据库，并在"读不懂"时回退到这一份（布局坏了绝不能让应用打不开）。
 */

/** 面板摆在哪儿。`stack` = 和参照面板挤在同一个格子，变成浏览器式标签页。 */
export type PanePlacement =
  | { kind: 'root' }
  | { kind: 'right-of'; reference: string }
  | { kind: 'below'; reference: string }
  | { kind: 'stack'; reference: string }

/** 一块面板的静态描述。尺寸只是"初始值"，之后由拖拽决定。 */
export type PaneSpec = {
  id: string
  title: string
  /** 交给哪个渲染器。第 3 步只有 `pane`（占位）；第 5 步换成组件目录里的类型 */
  component: string
  placement: PanePlacement
  /** 只在分割时有意义：这一格初始占多少像素（宽或高，看分割方向） */
  size?: number
  /** 加进来之后是否让它成为**当前标签页**（叠进同一格时才有意义） */
  active?: boolean
  /** 占位面板上写给作者看的说明：这一格将来放什么 */
  note: string
}

/** 传给渲染器的参数（会被 dockview 一起序列化，所以只放纯数据）。 */
export type PaneParams = {
  title: string
  note: string
}

/**
 * **新建卡片时的落点**（§17 D-108 记的那件"最烦的事"）。
 *
 * 就是 `PanePlacement` 去掉 `root`——根只能有一个，新卡片总得挨着谁。
 * 一套词汇两处用（出厂布局 / 新建落点），省得再造一个说法。
 */
export type NewPanelPlacement = Exclude<PanePlacement, { kind: 'root' }>

export const PLACEMENT_KINDS = ['stack', 'right-of', 'below'] as const
export type PlacementKind = (typeof PLACEMENT_KINDS)[number]

/** 人话说法（选择器与提示共用）。 */
export const PLACEMENT_LABELS: Record<PlacementKind, string> = {
  stack: '堆进去（和它叠成标签页）',
  'right-of': '在它右边新开一栏',
  below: '在它下面新开一行',
}

/** 造一个落点（把"选了什么"收成一个值）。 */
export function makePlacement(kind: PlacementKind, reference: string): NewPanelPlacement {
  switch (kind) {
    case 'stack':
      return { kind: 'stack', reference }
    case 'right-of':
      return { kind: 'right-of', reference }
    case 'below':
      return { kind: 'below', reference }
  }
}

/**
 * 落点 → dockview 的 `position`。
 *
 * `stack` → `within`（叠成标签页），`below` → `below`，其余 → `right`。
 * 这个翻译只在这里做一次：界面层不该知道 dockview 的枚举长什么样。
 */
export function toDockPosition(placement: NewPanelPlacement): {
  referencePanel: string
  direction: 'within' | 'right' | 'below'
} {
  switch (placement.kind) {
    case 'stack':
      return { referencePanel: placement.reference, direction: 'within' }
    case 'below':
      return { referencePanel: placement.reference, direction: 'below' }
    case 'right-of':
      return { referencePanel: placement.reference, direction: 'right' }
  }
}

/** 落点的人话描述（"会堆进「今天」"）。`titleOf` 把面板 id 翻成标题。 */
export function describePlacement(
  placement: NewPanelPlacement,
  titleOf: (id: string) => string,
): string {
  const where = `「${titleOf(placement.reference)}」`
  switch (placement.kind) {
    case 'stack':
      return `新卡片会堆进 ${where}（和它叠成标签页）`
    case 'right-of':
      return `新卡片会在 ${where} 右边新开一栏`
    case 'below':
      return `新卡片会在 ${where} 下面新开一行`
  }
}

/**
 * 首次启动"播种"的那张卡的面板 id。
 *
 * **面板 id 与定义 id 必须一致**——格子渲染器是拿面板 id 去共享状态里找自己的定义的
 * （见 ui/components/ComponentPane.tsx）。定义本身由 `ui/state.ts` 建（一张沙箱欢迎卡）。
 */
export const SEED_CARD_ID = 'sandbox-welcome'

/**
 * 出厂默认布局（规格 §4.1）：
 *   中（今天/看板/卡片，叠成标签堆叠）＋ 中下（清单）＋ 右（功能与 AI）
 *
 * 左栏（导航）**不再在停靠树里**（外壳改造）：它变成窗口自己那条可伸缩轨道
 * （`ui/SideRail`）——导航属于"窗口外壳"，不属于"工作台内容"。
 *
 * **顺序有意义**，而且是两条规矩：
 *   1. `root` 必须先出现，其余面板都要能找到自己的 `reference`（引用必须出现在前面）；
 *   2. 谁先加进来，谁就先占住位置。`assistant` 必须排在 `agenda` **前面**——
 *      否则"在 today 下面加一格"会把分割点抬到父级，「清单」就会横到右栏底下，
 *      右栏也就不能占满高度了（这条吃过亏，已用单测钉住）。
 */
export const DEFAULT_PANES: readonly PaneSpec[] = [
  {
    id: 'today',
    title: '今天',
    component: 'pane',
    placement: { kind: 'root' },
    note: '中：日历 / 看板 —— 与「看板」同格堆叠，拖动标签可换位置',
  },
  {
    id: 'board',
    title: '看板',
    component: 'pane',
    placement: { kind: 'stack', reference: 'today' },
    note: '中（第二个标签页）：与「今天」同一个格子',
  },
  {
    id: SEED_CARD_ID,
    title: '欢迎',
    component: 'sandbox',
    placement: { kind: 'stack', reference: 'today' },
    active: true,
    note: '首次启动播种的欢迎卡（沙箱卡片）：内容就是一段 HTML，读不到你的库',
  },
  {
    id: 'assistant',
    title: '功能 · AI',
    component: 'pane',
    placement: { kind: 'right-of', reference: 'today' },
    size: 300,
    note: '右侧：功能入口与 AI（M3′），占满整列高度',
  },
  {
    id: 'agenda',
    title: '清单',
    component: 'pane',
    placement: { kind: 'below', reference: 'today' },
    size: 260,
    note: '中下：与上方联动的列表（第 5 步接数据绑定）——只在中间那列下面',
  },
]
