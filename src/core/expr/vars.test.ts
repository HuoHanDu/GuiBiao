import { describe, expect, it } from 'vitest'
import { evaluateExpression } from './index'

/**
 * 变量支持（D-172）：状态条自定义格子要能写 `cpu > 80` 这种表达式。
 *
 * 设计约束：
 * - **不传入 vars 时，行为与之前完全一致**（老表达式只依赖函数）；
 * - 变量名与函数名互不干扰；
 * - 写成可执行代码是不可能的：这里只有字面量/变量/一元/二元/调用。
 */
describe('表达式变量（状态条自定义）', () => {
  const vars = {
    cpu: 91,
    mem_percent: 62.5,
    disk_free_gb: 16.8,
    collector_rows: 19,
    collector_ok: 1,
  }

  it('能读变量并参与运算', () => {
    expect(evaluateExpression('cpu > 80', { vars })).toEqual({ ok: true, value: true })
    expect(evaluateExpression('cpu + 9', { vars })).toEqual({ ok: true, value: 100 })
    expect(evaluateExpression('collector_ok == 1', { vars })).toEqual({ ok: true, value: true })
  })

  it('变量能参与字符串拼接（用来拼单位）', () => {
    expect(evaluateExpression("'已用 ' + mem_percent + '%'", { vars })).toEqual({
      ok: true,
      value: '已用 62.5%',
    })
  })

  it('没传 vars 时写变量会报"没有这个变量"（不会静默变 0）', () => {
    const result = evaluateExpression('cpu > 1')
    expect(result.ok).toBe(false)
    if (!result.ok) expect(result.message).toContain('没有叫「cpu」的变量')
  })

  it('变量与函数可以混用', () => {
    expect(evaluateExpression('cpu - 1', { vars })).toEqual({ ok: true, value: 90 })
    const called = evaluateExpression("days_between(now(), date('2030-01-01'))", {
      vars,
      now: new Date('2029-12-31T00:00:00Z'),
    })
    expect(called.ok).toBe(true)
  })
})
