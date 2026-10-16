import { describe, expect, it } from 'vitest'
import {
  daysInMonth,
  daysUntil,
  parseLocalDate,
  startOfLocalDay,
  startOfLocalMonth,
  today,
} from './dates'

describe('parseLocalDate', () => {
  it('正常日期解析成本地当天 0 点', () => {
    const date = parseLocalDate('2026-12-26')
    expect(date?.getFullYear()).toBe(2026)
    expect(date?.getMonth()).toBe(11)
    expect(date?.getDate()).toBe(26)
    expect(date?.getHours()).toBe(0)
  })

  it('挡掉不存在的日期与格式不对的字符串', () => {
    expect(parseLocalDate('2026-02-31')).toBeNull()
    expect(parseLocalDate('2026-13-01')).toBeNull()
    expect(parseLocalDate('2026-2-3')).toBeNull()
    expect(parseLocalDate('26-12-26')).toBeNull()
    expect(parseLocalDate('')).toBeNull()
  })
})

describe('daysUntil', () => {
  const now = new Date(2026, 9, 16, 17, 30) // 2026-10-16 17:30 本地时间

  it('算出正确的天数（10-16 → 12-26 是 71 天）', () => {
    expect(daysUntil('2026-12-26', now)).toBe(71)
  })

  it('当天是 0，已过是负数', () => {
    expect(daysUntil('2026-10-16', now)).toBe(0)
    expect(daysUntil('2026-10-15', now)).toBe(-1)
  })

  it('与"现在几点"无关（23:59 和 00:01 同一天结果一样）', () => {
    const late = new Date(2026, 9, 16, 23, 59, 59)
    const early = new Date(2026, 9, 16, 0, 0, 1)
    expect(daysUntil('2026-12-26', late)).toBe(daysUntil('2026-12-26', early))
  })

  it('跨年也对（12-31 → 01-01 是 1 天）', () => {
    expect(daysUntil('2027-01-01', new Date(2026, 11, 31, 8, 0))).toBe(1)
  })

  it('日期不合法返回 NaN', () => {
    expect(Number.isNaN(daysUntil('2026-02-31', now))).toBe(true)
  })
})

describe('startOfLocalDay / today', () => {
  it('把时刻归到当天 0 点', () => {
    const moment = new Date(2026, 9, 16, 17, 30, 45, 123)
    expect(startOfLocalDay(moment).getTime()).toBe(new Date(2026, 9, 16).getTime())
    expect(today(moment).getTime()).toBe(new Date(2026, 9, 16).getTime())
  })
})

describe('月份的两个助手', () => {
  it('归到当月 1 号 0 点', () => {
    const moment = new Date(2026, 9, 16, 17, 30)
    expect(startOfLocalMonth(moment).getTime()).toBe(new Date(2026, 9, 1).getTime())
  })

  it('算出当月天数（含闰年二月）', () => {
    expect(daysInMonth(new Date(2026, 9, 16))).toBe(31) // 10 月
    expect(daysInMonth(new Date(2026, 1, 10))).toBe(28) // 2026 年 2 月
    expect(daysInMonth(new Date(2028, 1, 10))).toBe(29) // 2028 年是闰年
  })
})
