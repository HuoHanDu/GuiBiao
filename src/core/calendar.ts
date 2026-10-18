/**
 * 日历视图的**纯数学**（M1′）。
 *
 * 纯 TypeScript：不碰 React / Tauri / SQLite，所以可以单测。
 * 三条规矩沿用旧 Flutter 版验证过的结论（`docs/legacy`）：
 *   1. **周一起始**（中国人的习惯，也是旧版的选择）；
 *   2. **固定 6×7 = 42 格**（不随月份变长度，翻月时版面不跳）；
 *   3. 跨月、跨年的补格由"前后各取几天"算出来，不做特例。
 */

import { formatLocalDate } from './dates'

const MS_PER_DAY = 86_400_000
/** 一屏固定 6 行 × 7 列 */
export const GRID_CELLS = 42

export type CalendarDay = {
  /** `YYYY-MM-DD`（本地日） */
  iso: string
  dayOfMonth: number
  /** 属于当前月（false = 前后月的补格） */
  inMonth: boolean
  isToday: boolean
}

/**
 * 某个月的 6×7 网格。
 * `month0` 是 0 起算的月份（和 JS 的 `Date` 一致，1 月 = 0）。
 */
export function monthGrid(year: number, month0: number, now: Date = new Date()): CalendarDay[] {
  const firstOfMonth = new Date(year, month0, 1)
  // getDay(): 周日=0；换成"周一=0"的偏移
  const offset = (firstOfMonth.getDay() + 6) % 7
  const todayIso = formatLocalDate(now)

  return Array.from({ length: GRID_CELLS }, (_, index) => {
    const date = new Date(year, month0, 1 - offset + index)
    const iso = formatLocalDate(date)
    return {
      iso,
      dayOfMonth: date.getDate(),
      inMonth: date.getFullYear() === year && date.getMonth() === month0,
      isToday: iso === todayIso,
    }
  })
}

/**
 * 某个月在时间轴上的**左闭右开**范围（微秒），给 `query` 的窗口过滤用。
 * 用整月而不是 42 格：网格里的补格日属于相邻月份，翻月时自然会带出来。
 */
export function monthRange(year: number, month0: number): { fromUs: number; toUs: number } {
  return {
    fromUs: new Date(year, month0, 1).getTime() * 1000,
    toUs: new Date(year, month0 + 1, 1).getTime() * 1000,
  }
}

/** 从微秒时间戳取"本地日"的 `YYYY-MM-DD`（用于把一行数据摆到格子里）。 */
export function isoDayOf(dueAtUs: number): string {
  return formatLocalDate(new Date(Math.round(dueAtUs / 1000)))
}

/** 上一个月 / 下一个月（跨年自动进位）。 */
export function shiftMonth(
  year: number,
  month0: number,
  delta: number,
): { year: number; month0: number } {
  const date = new Date(year, month0 + delta, 1)
  return { year: date.getFullYear(), month0: date.getMonth() }
}

/** 一个月份的中文标题（`2026年10月`）。 */
export function monthTitle(year: number, month0: number): string {
  return `${year}年${month0 + 1}月`
}

/** 月份有多少天（跨月比较用得到）。 */
export function daysOfMonth(year: number, month0: number): number {
  return new Date(year, month0 + 1, 0).getDate()
}

/** 只要日期的毫秒数（去掉时分秒），用于比较"同一天"。 */
export function dayStartMs(moment: Date): number {
  return new Date(moment.getFullYear(), moment.getMonth(), moment.getDate()).getTime()
}

/** 两个时间戳相差的整天数（用于布局里判断"是不是这一周"之类的后续需求）。 */
export function wholeDaysBetween(fromUs: number, toUs: number): number {
  return Math.round((Math.round(toUs / 1000) - Math.round(fromUs / 1000)) / MS_PER_DAY)
}
