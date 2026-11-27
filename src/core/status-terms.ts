/**
 * **状态栏自定义**（D-167 / Q28）。
 *
 * 状态条上每一格的"身份"就是它的 term（通道 / 库 / 表 / 布局 / 组件 / 同步 / 采集）。
 * 用户的选择存成一个**有序数组**：数组里有的就显示、顺序就是显示顺序；不在数组里的就是隐藏。
 *
 * 为什么用 term 当键：状态条的每一格本来就是由 term 驱动的，
 * 用它当键不用改行的构造，也不会因为以后加行而破坏已有配置（未知项会被忽略）。
 *
 * 注意：本文件在 `core` 层，**不能 import ui**（分层纪律）。
 * 所以这里只用一个结构类型 `{ term: string }`，不依赖 StatusBar 的 React 类型。
 */

export const STATUS_TERMS = [
  '通道',
  '库',
  '表',
  '布局',
  '组件',
  '同步',
  '采集',
  '电源',
  '电池',
  '网络',
] as const

export const STATUS_TERM_LABELS: Record<string, string> = {
  通道: '通道（版本号）',
  库: '库（文件名）',
  表: '表（数量）',
  布局: '布局（是否恢复）',
  组件: '组件（卡片数）',
  同步: '同步（状态／是否要上传）',
  采集: '采集（计划数与失败数）',
  电源: '电源（接电 / 电池供电）',
  电池: '电池（百分比与剩余时间）',
  网络: '网络（在线 / 离线）',
}

/**
 * **只有开发者才关心的格子**（D-168）。
 *
 * 作者的原话："通道、布局、采集、库、组件都可以收起来，做成开发者模式里可选打开"；
 * 同步要留着（它回答"我的东西存上没有"，是用户真关心的）。
 * 表（几张表）也一并归进来 —— 它同样是实现细节，一句话就能改回去。
 */
export const STATUS_TERM_DEV_ONLY: ReadonlySet<string> = new Set(['通道', '库', '表', '布局', '组件', '采集'])

/** 默认只显示"用户该看的"（同步），加上电源/批次/网络这三格（电池没有就不显示）。 */
export const DEFAULT_STATUS_TERMS: readonly string[] = ['同步', '电源', '电池', '网络']

/**
 * 解析库里的配置：只认已知 term、去重、丢掉未知项。
 * 返回的数组就是"要显示的那些，按此顺序"。
 */
export function parseStatusTerms(raw: string | null | undefined): string[] {
  if (raw === null || raw === undefined || raw.trim() === '') return [...DEFAULT_STATUS_TERMS]
  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch {
    return [...DEFAULT_STATUS_TERMS]
  }
  if (!Array.isArray(parsed)) return [...DEFAULT_STATUS_TERMS]
  const known = new Set<string>(STATUS_TERMS)
  const result: string[] = []
  for (const item of parsed) {
    if (typeof item !== 'string') continue
    if (!known.has(item)) continue
    if (result.includes(item)) continue
    result.push(item)
  }
  return result
}

/** 按配置重排／过滤（保留输入里的行对象，只改顺序与可见性）。 */
export function orderByStatusTerms<T extends { term: string }>(
  rows: readonly T[],
  terms: readonly string[],
): T[] {
  const byTerm = new Map(rows.map((row) => [row.term, row]))
  const ordered: T[] = []
  for (const term of terms) {
    const row = byTerm.get(term)
    if (row !== undefined) {
      ordered.push(row)
      byTerm.delete(term)
    }
  }
  return ordered
}
