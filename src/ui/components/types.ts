import type { ComponentDefinition, QueryRange, QuerySort } from '../../core/component'
import type { ResolvedBinding } from '../../data/bindings'
import type { Row } from '../../shell/tauri'

/**
 * 组件发给外壳的**意图**（写操作）。
 *
 * 为什么不让组件自己写：规格 §5.2 的纪律是"组件只声明 data 取数、不碰库"；
 * 写更危险（会改用户的数据），所以组件最多说"我想把这条标记完成 / 我想改这条"，
 * **由外壳执行、由外壳刷新**。这样"谁能写"永远只有一处。
 * 将来 AI 提议的写入也要走同一条路，只是中间多一张确认卡片（规格 §6.2）。
 */
export type CardIntent =
  | { kind: 'set-task-done'; id: string; done: boolean }
  | { kind: 'edit-task'; id: string; title: string; dueAtUs: number | null }
  | { kind: 'delete-task'; id: string; title: string }

/**
 * 目录里每个渲染器收到的东西：**定义 ＋ 已经取到的值**（＋ 临时排序 ＋ 发意图的口子）。
 *
 * 注意这里没有 `invoke`、没有 SQL——取数发生在 `src/data`，渲染器只负责把值摆出来。
 * 这就是规格 §5.2"组件不查库"在代码里的边界。
 *
 * `sort` / `onSort` 是**视图状态**：表格点表头时用它（见 core/component.ts 的 `QuerySort`）。
 * 渲染器不自己改定义，只是"请求换个看法"，重新取数由格子渲染器负责。
 */
export type CardRenderProps = {
  /**
   * 刷新令牌：外壳每次「刷新」就 +1。
   *
   * 为什么需要它：有些卡片**自己**用 `gbQuery` 取数（而不是靠 data 绑定），
   * 外壳推的 payload 对它们是空的 —— 只重推 payload 的话，点「刷新」它们纹丝不动。
   * 所以额外给一个单调递增的令牌，沙箱收到就重新取数。
   */
  refreshToken?: number
  definition: ComponentDefinition
  values: readonly ResolvedBinding[]
  sort?: QuerySort | null
  onSort?: (column: string) => void
  /** 组件只发意图，不执行（执行在外壳，见 CardIntent 的注释） */
  onIntent?: (intent: CardIntent) => void
  /**
   * 请求一个**时间窗口**（日历翻月用）：外壳把它叠到取数上再查一次。
   * 和 `onSort` 一样，这是视图状态，不进定义、不落库。
   */
  onWindow?: (range: QueryRange) => void
}

/** 取第 `index` 条声明算出来的**那个数**；形状不对就给 null（由调用方说人话）。 */
export function numberAt(
  values: readonly ResolvedBinding[],
  index = 0,
): { value: number; unit: string; source: string } | null {
  const binding = values[index]
  if (binding === undefined || binding.shape !== 'number') return null
  return { value: binding.value, unit: binding.unit, source: binding.source }
}

/** 取第 `index` 条声明查出来的**那些行**；形状不对就给 null。 */
export function rowsAt(
  values: readonly ResolvedBinding[],
  index = 0,
): { columns: string[]; rows: Row[]; source: string } | null {
  const binding = values[index]
  if (binding === undefined || binding.shape !== 'rows') return null
  return { columns: binding.columns, rows: binding.rows, source: binding.source }
}
