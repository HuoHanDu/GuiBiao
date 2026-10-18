import { describe, expect, it } from 'vitest'
import {
  GRID_CELLS,
  monthGrid,
  monthRange,
  monthTitle,
  isoDayOf,
  shiftMonth,
  daysOfMonth,
  wholeDaysBetween,
} from './calendar'

/** 2026-10-18 15:00 本地时间 */
const NOW = new Date(2026, 9, 18, 15, 0)

describe('monthGrid —— 6×7 周一起始', () => {
  it('固定 42 格', () => {
    expect(monthGrid(2026, 9, NOW)).toHaveLength(GRID_CELLS)
  })

  it('第一格永远是周一（拿几组月份反查）', () => {
    for (const [year, month0] of [
      [2026, 9],
      [2026, 0],
      [2026, 1],
      [2027, 5],
      [2028, 1],
    ] as const) {
      const first = monthGrid(year, month0, NOW)[0]
      const [y, m, d] = first.iso.split('-').map(Number)
      expect(new Date(y, m - 1, d).getDay(), `${year}-${month0 + 1} 的第一格`).toBe(1)
    }
  })

  it('2026 年 10 月：1 号是周四，所以网格从 9-28（周一）开始，31 天在月内', () => {
    const grid = monthGrid(2026, 9, NOW)
    expect(grid[0].iso).toBe('2026-09-28')
    expect(grid[41].iso).toBe('2026-11-08')
    expect(grid.filter((day) => day.inMonth)).toHaveLength(31)
    expect(grid.find((day) => day.isToday)?.iso).toBe('2026-10-18')
  })

  it('跨年：12 月的网格里同时有 11 月和次年 1 月的补格', () => {
    const grid = monthGrid(2026, 11, NOW)
    expect(grid.some((day) => day.iso.startsWith('2026-11'))).toBe(true)
    expect(grid.some((day) => day.iso.startsWith('2027-01'))).toBe(true)
    expect(grid.filter((day) => day.inMonth)).toHaveLength(31)
  })

  it('闰年二月：29 天', () => {
    expect(monthGrid(2028, 1, NOW).filter((day) => day.inMonth)).toHaveLength(29)
    expect(monthGrid(2026, 1, NOW).filter((day) => day.inMonth)).toHaveLength(28)
  })

  it('只有一天是今天', () => {
    expect(monthGrid(2026, 9, NOW).filter((day) => day.isToday)).toHaveLength(1)
  })
})

describe('monthRange —— 查询窗口', () => {
  it('左闭右开，正好覆盖整月', () => {
    const { fromUs, toUs } = monthRange(2026, 9)
    expect(new Date(fromUs / 1000).getDate()).toBe(1)
    expect(new Date(fromUs / 1000).getMonth()).toBe(9)
    // 右端是下个月 1 号 0 点
    expect(new Date(toUs / 1000).getMonth()).toBe(10)
    expect(new Date(toUs / 1000).getDate()).toBe(1)
    expect(wholeDaysBetween(fromUs, toUs)).toBe(31)
  })
})

describe('小工具', () => {
  it('shiftMonth 跨年进位', () => {
    expect(shiftMonth(2026, 11, 1)).toEqual({ year: 2027, month0: 0 })
    expect(shiftMonth(2026, 0, -1)).toEqual({ year: 2025, month0: 11 })
  })

  it('monthTitle / daysOfMonth', () => {
    expect(monthTitle(2026, 9)).toBe('2026年10月')
    expect(daysOfMonth(2028, 1)).toBe(29)
    expect(daysOfMonth(2026, 1)).toBe(28)
  })

  it('isoDayOf 把微秒时间戳换成本地日', () => {
    const stamp = new Date(2026, 9, 25, 23, 30).getTime() * 1000
    expect(isoDayOf(stamp)).toBe('2026-10-25')
  })
})
