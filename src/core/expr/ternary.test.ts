import { describe, expect, it } from 'vitest'
import { evaluateExpression } from './index'

/**
 * 三元表达式（D-174）：`条件 ? 真值 : 假值`。
 *
 * 状态条上最常见的用法就是"超过阈值换个说法"：
 *   cpu > 80 ? '🔥 高负载' : round(cpu) + '%'
 */
describe('三元表达式', () => {
  it('按条件取分支', () => {
    expect(evaluateExpression("1 > 0 ? 'yes' : 'no'")).toEqual({ ok: true, value: 'yes' })
    expect(evaluateExpression("1 < 0 ? 'yes' : 'no'")).toEqual({ ok: true, value: 'no' })
  })

  it('右结合：a ? b : c ? d : e 等于 a ? b : (c ? d : e)', () => {
    expect(evaluateExpression('false ? 1 : false ? 2 : 3')).toEqual({ ok: true, value: 3 })
    expect(evaluateExpression('false ? 1 : true ? 2 : 3')).toEqual({ ok: true, value: 2 })
  })

  it('没走到的分支不会被求值（和 and/or 一样短路）', () => {
    expect(evaluateExpression('true ? 1 : 1 / 0')).toEqual({ ok: true, value: 1 })
  })

  it('比较表达式优先于三元', () => {
    const result = evaluateExpression('cpu > 80 ? 1 : 0', { vars: { cpu: 91 } })
    expect(result).toEqual({ ok: true, value: 1 })
  })

  it('少了冒号要报人话', () => {
    const result = evaluateExpression("1 ? 'a'")
    expect(result.ok).toBe(false)
    if (!result.ok) expect(result.message).toContain('?')
  })

  it('能嵌套在函数参数里', () => {
    expect(evaluateExpression("round(cpu > 50 ? 1.6 : 2.4)", { vars: { cpu: 90 } })).toEqual({
      ok: true,
      value: 2,
    })
  })
})
