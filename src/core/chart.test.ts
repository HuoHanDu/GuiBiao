import { describe, expect, it } from 'vitest'
import { PIE_MAX_SLICES, formatGroupLabel, groupForPie, sliceAngles, sliceRatios } from './chart'

const rows = (values: (string | number | null)[]) => values.map((value) => ({ priority: value }))

describe('groupForPie —— 把行聚成饼图的几块', () => {
  it('按数量从大到小排，同类合在一起', () => {
    const slices = groupForPie(rows([1, 2, 2, 3, 3, 3]), 'priority')
    expect(slices).toEqual([
      { label: '3', value: 3 },
      { label: '2', value: 2 },
      { label: '1', value: 1 },
    ])
  })

  it('空值也算一块（"有多少条没填"是信息）', () => {
    const slices = groupForPie(rows([null, null, 1]), 'priority')
    expect(slices.find((slice) => slice.label === '（空）')?.value).toBe(2)
  })

  it('列不存在 → 全部算作空值，而不是崩', () => {
    const slices = groupForPie([{ other: 1 }, { other: 2 }], 'priority')
    expect(slices).toEqual([{ label: '（空）', value: 2 }])
  })

  it(`超过 ${PIE_MAX_SLICES} 类时，后面的并成「其他」`, () => {
    const input = Array.from({ length: 10 }, (_, index) => ({ priority: `p${index}` }))
    const slices = groupForPie(input, 'priority', 4)
    expect(slices).toHaveLength(4)
    expect(slices[3].label).toContain('其他')
    expect(slices[3].value).toBe(7) // 10 个各 1 条：留 3 块，剩下 7 条并成其他
  })

  it('空输入 → 空数组（不返回 "无数据" 那种假块）', () => {
    expect(groupForPie([], 'priority')).toEqual([])
  })
})

describe('比例与角度', () => {
  it('比例加起来是 1', () => {
    const slices = [
      { label: 'a', value: 3 },
      { label: 'b', value: 1 },
    ]
    const ratios = sliceRatios(slices)
    expect(ratios).toEqual([0.75, 0.25])
    expect(ratios.reduce((sum, ratio) => sum + ratio, 0)).toBe(1)
  })

  it('角度首尾相接、总共 360', () => {
    const angles = sliceAngles([0.5, 0.25, 0.25])
    expect(angles[0]).toEqual({ from: 0, to: 180 })
    expect(angles[2].to).toBeCloseTo(360, 6)
  })

  it('全零 → 角度全零（渲染方据此显示"没有数据"）', () => {
    expect(sliceRatios([{ label: 'a', value: 0 }])).toEqual([0])
  })
})
describe('formatGroupLabel —— 类目怎么说人话', () => {
  it('时间列（*_us）转成本地日期，不显示微秒数', () => {
    const label = formatGroupLabel(1792166400000000, 'due_at_us')
    expect(label).toMatch(/^\d{4}-\d{2}-\d{2}$/)
  })

  it('布尔说"是/否"，空值说"（空）"', () => {
    expect(formatGroupLabel(true, 'is_hard')).toBe('是')
    expect(formatGroupLabel(false, 'is_hard')).toBe('否')
    expect(formatGroupLabel(null, 'priority')).toBe('（空）')
    expect(formatGroupLabel(undefined, 'priority')).toBe('（空）')
  })

  it('普通数字/文字原样（不该被误当日期的列）', () => {
    expect(formatGroupLabel(3, 'priority')).toBe('3')
    expect(formatGroupLabel('学习', 'name')).toBe('学习')
  })
})