import { describe, expect, it } from 'vitest'
import {
  QueryRateLimiter,
  SANDBOX_QUERY_FAILURE_TEXT,
  parseSandboxQuery,
  parseSandboxScopes,
} from './sandbox'

describe('parseSandboxQuery —— 沙箱发来的查询请求', () => {
  it('正常请求通过，并补上默认条数', () => {
    const result = parseSandboxQuery({ table: 'task', filter: 'open', limit: 10 })
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.query).toEqual({ table: 'task', filter: 'open', limit: 10 })
  })

  it('不写条数 → 默认 50（不是无限）', () => {
    const result = parseSandboxQuery({ table: 'task' })
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.query.limit).toBe(50)
  })

  it('表名/过滤/条数/排序方向都要过白名单', () => {
    expect(parseSandboxQuery({ table: 'secret' }).ok).toBe(false)
    expect(parseSandboxQuery({ table: 'task', filter: 'weird' }).ok).toBe(false)
    expect(parseSandboxQuery({ table: 'task', limit: 9999 }).ok).toBe(false)
    expect(parseSandboxQuery({ table: 'task', limit: 0 }).ok).toBe(false)
    expect(parseSandboxQuery({ table: 'task', descending: 'yes' }).ok).toBe(false)
    expect(parseSandboxQuery('不是对象').ok).toBe(false)
  })

  it('列名只认标识符（挡掉注入）', () => {
    expect(parseSandboxQuery({ table: 'task', columns: ['title; DROP TABLE task'] }).ok).toBe(false)
    expect(parseSandboxQuery({ table: 'task', columns: ['title'] }).ok).toBe(true)
  })

  it('声明了作用域就按作用域收窄', () => {
    const scopes = [{ table: 'task', columns: ['title'] }]
    expect(parseSandboxQuery({ table: 'event' }, scopes).ok).toBe(false)
    expect(parseSandboxQuery({ table: 'task', columns: ['due_at_us'] }, scopes).ok).toBe(false)
    expect(parseSandboxQuery({ table: 'task', columns: ['title'] }, scopes).ok).toBe(true)
  })

  it('采集结果表 collector_row 也能查（P2 的数据通道）', () => {
    expect(parseSandboxQuery({ table: 'collector_row', limit: 10 }).ok).toBe(true)
    expect(parseSandboxQuery({ table: 'collector_row', filter: 'open' }).ok).toBe(false)
  })

  it('每条失败原因都有中文说法', () => {
    for (const text of Object.values(SANDBOX_QUERY_FAILURE_TEXT)) expect(text).not.toBe("")
  })
})

describe('parseSandboxScopes —— 卡片声明的权限', () => {
  it('合法的作用域被保留', () => {
    expect(parseSandboxScopes([{ table: 'task', columns: ['title'] }])).toEqual([
      { table: 'task', columns: ['title'] },
    ])
  })

  it('不合法就当没写（返回空数组＝不限制，宁可这样也不要半截权限）', () => {
    expect(parseSandboxScopes([{ table: 'secret' }])).toEqual([])
    expect(parseSandboxScopes([{ table: 'task', columns: ['a b'] }])).toEqual([])
    expect(parseSandboxScopes('nope')).toEqual([])
  })
})

describe('QueryRateLimiter —— 5 秒内最多 20 次', () => {
  it('第 21 次被挡，过窗口后恢复', () => {
    const limiter = new QueryRateLimiter(5000, 20)
    for (let index = 0; index < 20; index += 1) expect(limiter.take(1000)).toBe(true)
    expect(limiter.take(1000)).toBe(false)
    expect(limiter.take(1000 + 5001)).toBe(true)
  })
})
