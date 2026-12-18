import { describe, expect, it } from 'vitest'
import { parseCustomItems, pickField } from './custom-status'

describe('parseCustomItems —— 自定义状态栏格子持久化', () => {
  it('采集型格子同时保留 source / field / suffix / expr（重启后表达式不丢失）', () => {
    const raw = JSON.stringify([
      {
        id: 'status-c1',
        label: '用量',
        kind: 'collector',
        source: 'oc-usage',
        field: 'weekly.used_percent',
        suffix: '%',
        expr: "collector_ok ? collector_rows + ' 条' : '异常'",
      },
    ])
    expect(parseCustomItems(raw)).toEqual([
      {
        id: 'status-c1',
        label: '用量',
        kind: 'collector',
        source: 'oc-usage',
        field: 'weekly.used_percent',
        suffix: '%',
        expr: "collector_ok ? collector_rows + ' 条' : '异常'",
      },
    ])
  })

  it('指标型格子保留 metric 与 expr，丢弃非法项与重复 id', () => {
    const raw = JSON.stringify([
      { id: 's1', label: 'CPU', kind: 'metric', metric: 'cpu', expr: "round(cpu) + '%'" },
      { id: 's1', label: '重复', kind: 'metric', metric: 'mem' },
      { id: 's2', label: '非法指标', kind: 'metric', metric: 'gpu' },
      { id: 's3', label: '缺来源', kind: 'collector', source: '   ' },
    ])
    expect(parseCustomItems(raw)).toEqual([
      { id: 's1', label: 'CPU', kind: 'metric', metric: 'cpu', expr: "round(cpu) + '%'" },
    ])
  })
})

describe('pickField —— 点路径提取采集字段', () => {
  it('支持嵌套对象与数组下标，不读取原型链属性', () => {
    const payload = JSON.stringify({ data: { items: [{ count: 12 }] } })
    expect(pickField(payload, 'data.items.0.count')).toBe('12')
    expect(pickField(payload, 'data.toString')).toBeNull()
    expect(pickField(payload, 'data.missing')).toBeNull()
  })
})
