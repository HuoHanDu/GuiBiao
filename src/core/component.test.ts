import { describe, expect, it } from 'vitest'
import {
  DEFINITION_FAILURE_TEXT,
  DEFINITION_VERSION,
  createMetricDefinition,
  parseDefinition,
} from './component'

const KNOWN = ['pane', 'metric']

function raw(overrides: Record<string, unknown> = {}): string {
  return JSON.stringify({
    id: 'metric-1',
    type: 'metric',
    title: '倒计时',
    props: { label: '距离考研' },
    data: [{ kind: 'days-until', date: '2026-12-26' }],
    version: DEFINITION_VERSION,
    ...overrides,
  })
}

describe('parseDefinition —— 读不懂的定义要被挡住', () => {
  it('空 / 非法 JSON / 非对象', () => {
    expect(parseDefinition(null, KNOWN)).toEqual({ ok: false, reason: 'empty' })
    expect(parseDefinition('{ 坏', KNOWN)).toEqual({ ok: false, reason: 'not-json' })
    expect(parseDefinition('[]', KNOWN)).toEqual({ ok: false, reason: 'not-object' })
  })

  it('版本不认识', () => {
    expect(parseDefinition(raw({ version: 99 }), KNOWN)).toEqual({
      ok: false,
      reason: 'unknown-version',
    })
  })

  it('结构不对（缺 data / 缺 props / 空 id）', () => {
    expect(parseDefinition(raw({ data: undefined }), KNOWN)).toEqual({
      ok: false,
      reason: 'bad-shape',
    })
    expect(parseDefinition(raw({ props: undefined }), KNOWN)).toEqual({
      ok: false,
      reason: 'bad-shape',
    })
    expect(parseDefinition(raw({ id: '' }), KNOWN)).toEqual({ ok: false, reason: 'bad-shape' })
  })

  it('类型不在目录里', () => {
    expect(parseDefinition(raw({ type: 'sandbox' }), KNOWN)).toEqual({
      ok: false,
      reason: 'unknown-type',
    })
  })

  it('取数声明不认识（未知 kind、白名单外的表、坏日期）', () => {
    expect(parseDefinition(raw({ data: [{ kind: 'http' }] }), KNOWN)).toEqual({
      ok: false,
      reason: 'unknown-binding',
    })
    expect(parseDefinition(raw({ data: [{ kind: 'count', table: 'secrets' }] }), KNOWN)).toEqual({
      ok: false,
      reason: 'unknown-binding',
    })
    expect(parseDefinition(raw({ data: [{ kind: 'days-until', date: '2026-2-3' }] }), KNOWN)).toEqual(
      { ok: false, reason: 'unknown-binding' },
    )
    expect(parseDefinition(raw({ data: [{ kind: 'days-until', date: '2026-02-31' }] }), KNOWN)).toEqual(
      { ok: false, reason: 'unknown-binding' },
    )
  })

  it('每种失败都有中文说明', () => {
    for (const text of Object.values(DEFINITION_FAILURE_TEXT)) {
      expect(text.length).toBeGreaterThan(0)
    }
  })
})

describe('parseDefinition —— 读得懂的时候', () => {
  it('合法定义原样通过', () => {
    const result = parseDefinition(raw(), KNOWN)
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.definition.id).toBe('metric-1')
    expect(result.definition.type).toBe('metric')
    expect(result.definition.data).toEqual([{ kind: 'days-until', date: '2026-12-26' }])
  })

  it('三种取数声明都认', () => {
    const bindings = [
      { kind: 'static', value: 3, unit: '个' },
      { kind: 'count', table: 'task' },
      { kind: 'days-until', date: '2026-12-26' },
    ]
    const result = parseDefinition(raw({ data: bindings }), KNOWN)
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.definition.data).toEqual(bindings)
  })

  it('表达式声明也认（第 6 步），语法错留到求值时报', () => {
    const bindings = [
      { kind: 'expr', source: "days_between(now(), date('2026-12-26'))", unit: '天' },
      { kind: 'expr', source: '1 +' }, // 语法是错的，但**定义层放行**：卡片上给人话错
    ]
    const result = parseDefinition(raw({ data: bindings }), KNOWN)
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.definition.data).toEqual(bindings)
  })

  it('表达式声明的外壳校验：空串 / 超长 / 不是字符串都不认', () => {
    for (const bad of [{ kind: 'expr', source: '  ' }, { kind: 'expr', source: 'x'.repeat(501) }, { kind: 'expr' }]) {
      expect(parseDefinition(raw({ data: [bad] }), KNOWN)).toEqual({
        ok: false,
        reason: 'unknown-binding',
      })
    }
  })

  it('允许没有取数声明（data 为空数组）', () => {
    const result = parseDefinition(raw({ data: [] }), KNOWN)
    expect(result.ok).toBe(true)
  })
})

describe('出厂预设自己也要站得住', () => {
  it('三种预设都能通过校验', () => {
    for (const preset of ['countdown', 'task-count', 'expr-countdown'] as const) {
      const definition = createMetricDefinition(preset, `metric-${preset}`)
      const result = parseDefinition(JSON.stringify(definition), KNOWN)
      expect(result.ok).toBe(true)
    }
  })

  it('倒计时指向规格里那个日期', () => {
    const definition = createMetricDefinition('countdown', 'metric-x')
    expect(definition.data).toEqual([{ kind: 'days-until', date: '2026-12-26' }])
  })

  it('表达式预设用的是第 6 步那个表达式', () => {
    const definition = createMetricDefinition('expr-countdown', 'metric-y')
    expect(definition.data).toEqual([
      { kind: 'expr', source: "days_between(now(), date('2026-12-26'))", unit: '天' },
    ])
  })
})
