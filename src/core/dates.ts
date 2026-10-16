/**
 * 日期算术（第 5 步）。
 *
 * 纯 TypeScript，不碰时区数据库、不碰 window。
 * 第 6 步的自写表达式求值器会把这里当函数白名单的第一批成员（`days_between` / `now` / `date`），
 * 所以现在就把"归零到本地日"的规则钉在这里，免得以后两处各算一套。
 */

const MS_PER_DAY = 86_400_000
const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/

/** 把一个时刻归到**本地**当天的 0 点。 */
export function startOfLocalDay(moment: Date): Date {
  return new Date(moment.getFullYear(), moment.getMonth(), moment.getDate())
}

/** 解析 `YYYY-MM-DD` 成本地当天 0 点；不合法或不存在（如 2026-02-31）返回 null。 */
export function parseLocalDate(iso: string): Date | null {
  const matched = ISO_DATE.exec(iso)
  if (!matched) return null

  const year = Number(matched[1])
  const month = Number(matched[2]) - 1
  const day = Number(matched[3])
  const date = new Date(year, month, day)

  // 反查一遍：JS 的 Date 会把 2 月 31 日"顺延"成 3 月 3 日，得挡掉
  if (date.getFullYear() !== year || date.getMonth() !== month || date.getDate() !== day) {
    return null
  }
  return date
}

/**
 * 距离目标日还有几天：当天 = 0，已过为负，日期不合法为 NaN。
 *
 * 为什么先归零再减：两端都取当天 0 点，结果与"现在几点"无关；
 * 夏令时那天差 23 或 25 小时，`Math.round` 把它扳回整数天。
 */
export function daysUntil(iso: string, now: Date = new Date()): number {
  const target = parseLocalDate(iso)
  if (target === null) return Number.NaN

  const from = startOfLocalDay(now)
  return Math.round((target.getTime() - from.getTime()) / MS_PER_DAY)
}

/** 把一个时刻归到**本地**当月的 1 号 0 点。 */
export function startOfLocalMonth(moment: Date): Date {
  return new Date(moment.getFullYear(), moment.getMonth(), 1)
}

/** 那个月有多少天（`new Date(y, m+1, 0)` 就是"下个月的第 0 天"＝本月最后一天）。 */
export function daysInMonth(moment: Date): number {
  return new Date(moment.getFullYear(), moment.getMonth() + 1, 0).getDate()
}

/** 今天。 */
export function today(now: Date = new Date()): Date {
  return startOfLocalDay(now)
}
