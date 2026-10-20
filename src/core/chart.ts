/**
 * **图表的"算"这一层**（M6′ P3）。
 *
 * 为什么把分组放在 core：饼图的核心不是 SVG，而是"把一堆行按某列聚成几块"。
 * 那是纯逻辑、最容易错（空值、顺序、太多类目），所以它必须能单测——
 * 而 SVG 只是最后一步画出来。
 */

import { formatLocalDate } from './dates'

/** 一行扁平数据（列名 → 值）。core 不认识 SQLite 的行类型，所以自己定一个最小形状。 */
export type FlatRow = Record<string, string | number | boolean | null | undefined>

export type Slice = {
  /** 类目名（直接当图例文字用） */
  label: string
  /** 这个类目有几行 */
  value: number
}

/** 饼图最多画几块：再多就挤成一团，剩下的归到「其他」。 */
export const PIE_MAX_SLICES = 6

/** 空值统一说成「（空）」，别在图上出现 "undefined"。 */
const EMPTY_LABEL = '（空）'

/**
 * 类目标签怎么说人话。
 *
 * 为什么需要：饼图默认按列分组，而库里的时间列是**整数微秒**——
 * 直接显示会得到 `1792166400000000` 这种没人看得懂的数字（第一版就是这样）。
 * 所以按列名判断：`*_us` 转成本地日期、布尔转"是/否"、空值说"（空）"。
 */
export function formatGroupLabel(value: FlatRow[string], column: string): string {
  if (value === null || value === undefined || value === '') return EMPTY_LABEL
  if (typeof value === 'boolean') return value ? '是' : '否'
  if (typeof value === 'number' && column.endsWith('_us')) {
    return formatLocalDate(new Date(value / 1000))
  }
  return String(value)
}

/**
 * 按某一列把行聚成饼图的几块。
 *
 * 三个细节：
 *  1. **按数量从大到小**排（人看饼图时习惯先看最大的）
 *  2. 超过 `maxSlices` 的**合并成「其他」**（不然图例会糊成一片）
 *  3. 空值也占一块（"有多少条没填"本身就是信息）
 */
export function groupForPie(
  rows: readonly FlatRow[],
  column: string,
  maxSlices: number = PIE_MAX_SLICES,
): Slice[] {
  const counts = new Map<string, number>()

  for (const row of rows) {
    const label = formatGroupLabel(row[column], column)
    counts.set(label, (counts.get(label) ?? 0) + 1)
  }

  const sorted = [...counts.entries()]
    .map(([label, value]) => ({ label, value }))
    .sort((left, right) => right.value - left.value || left.label.localeCompare(right.label, 'zh-Hans-CN'))

  if (sorted.length <= maxSlices) return sorted

  // 保留前 maxSlices-1 块，剩下的并成「其他」
  const head = sorted.slice(0, Math.max(1, maxSlices - 1))
  const rest = sorted.slice(Math.max(1, maxSlices - 1))
  const other = rest.reduce((sum, slice) => sum + slice.value, 0)
  return [...head, { label: `其他（${rest.length} 项）`, value: other }]
}

/** 饼图各块占的比例（0–1，最后的误差补到最大那块上，保证总和为 1）。 */
export function sliceRatios(slices: readonly Slice[]): number[] {
  const total = slices.reduce((sum, slice) => sum + slice.value, 0)
  if (total <= 0) return slices.map(() => 0)
  return slices.map((slice) => slice.value / total)
}

/** 画扇形用的角度（起点角 → 终点角），并处理"整圆"这种退化情况。 */
export function sliceAngles(ratios: readonly number[]): { from: number; to: number }[] {
  let cursor = 0
  return ratios.map((ratio) => {
    const from = cursor
    cursor += ratio * 360
    return { from, to: cursor }
  })
}
