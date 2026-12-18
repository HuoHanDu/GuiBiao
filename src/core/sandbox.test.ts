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

  it('声明了作用域就按作用域收窄；省略 columns 时自动收窄到白名单列（防绕过）', () => {
    const scopes = [{ table: 'task', columns: ['title'] }]
    expect(parseSandboxQuery({ table: 'event' }, scopes).ok).toBe(false)
    expect(parseSandboxQuery({ table: 'task', columns: ['due_at_us'] }, scopes).ok).toBe(false)
    expect(parseSandboxQuery({ table: 'task', columns: ['title'] }, scopes).ok).toBe(true)

    const omitted = parseSandboxQuery({ table: 'task' }, scopes)
    expect(omitted.ok).toBe(true)
    if (omitted.ok) expect(omitted.query.columns).toEqual(['title'])

    // 空列白名单 = 该表一列都不许读
    expect(parseSandboxQuery({ table: 'task' }, [{ table: 'task', columns: [] }]).ok).toBe(false)
  })

  it('采集结果表 collector_row 也能查（含 filter: all）', () => {
    expect(parseSandboxQuery({ table: 'collector_row', limit: 10 }).ok).toBe(true)
    expect(parseSandboxQuery({ table: 'collector_row', filter: 'all' }).ok).toBe(true)
    expect(parseSandboxQuery({ table: 'collector_row', filter: 'open' }).ok).toBe(false)
  })

  it('每条失败原因都有中文说法', () => {
    for (const text of Object.values(SANDBOX_QUERY_FAILURE_TEXT)) expect(text).not.toBe('')
  })
})

describe('parseSandboxScopes —— 卡片声明的权限（fail-closed）', () => {
  it('未传 scopes → unrestricted', () => {
    expect(parseSandboxScopes(undefined)).toEqual({ mode: 'unrestricted' })
  })

  it('合法的作用域被保留为 restricted', () => {
    expect(parseSandboxScopes([{ table: 'task', columns: ['title'] }])).toEqual({
      mode: 'restricted',
      scopes: [{ table: 'task', columns: ['title'] }],
    })
  })

  it('不合法就返回 invalid 并拒绝全部查询（绝不 fail-open 成不限制）', () => {
    const bad1 = parseSandboxScopes([{ table: 'secret' }])
    const bad2 = parseSandboxScopes([{ table: 'task', columns: ['a b'] }])
    const bad3 = parseSandboxScopes('nope')
    expect(bad1).toEqual({ mode: 'invalid' })
    expect(bad2).toEqual({ mode: 'invalid' })
    expect(bad3).toEqual({ mode: 'invalid' })
    expect(parseSandboxQuery({ table: 'task' }, bad1)).toEqual({
      ok: false,
      reason: 'out-of-scope',
    })
  })

  it('显式传空数组 scopes: [] 表示禁止读任何表', () => {
    const empty = parseSandboxScopes([])
    expect(empty).toEqual({ mode: 'restricted', scopes: [] })
    expect(parseSandboxQuery({ table: 'task' }, empty)).toEqual({
      ok: false,
      reason: 'out-of-scope',
    })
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

describe('parseSandboxQuery —— 等值过滤（Q27）', () => {
  const base = { table: 'collector_row', columns: ['source', 'payload_json'] }

  it('正常：按来源过滤', () => {
    const result = parseSandboxQuery({ ...base, where: { source: 'oc-usage' } })
    expect(result.ok).toBe(true)
    if (result.ok) expect(result.query.where).toEqual({ source: 'oc-usage' })
  })

  it('不写 where 就没有这个字段（不影响老调用）', () => {
    const result = parseSandboxQuery(base)
    expect(result.ok).toBe(true)
    if (result.ok) expect(result.query.where).toBeUndefined()
  })

  it('空对象 / 超过 4 组 / 非对象都拒绝', () => {
    expect(parseSandboxQuery({ ...base, where: {} })).toEqual({ ok: false, reason: 'bad-where' })
    expect(parseSandboxQuery({ ...base, where: 'source=oc' })).toEqual({ ok: false, reason: 'bad-where' })
    expect(
      parseSandboxQuery({
        ...base,
        where: { a: '1', b: '2', c: '3', d: '4', e: '5' },
      }),
    ).toEqual({ ok: false, reason: 'bad-where' })
  })

  it('值必须是字符串，且 1–200 字', () => {
    expect(parseSandboxQuery({ ...base, where: { source: 1 } })).toEqual({ ok: false, reason: 'bad-where' })
    expect(parseSandboxQuery({ ...base, where: { source: '' } })).toEqual({ ok: false, reason: 'bad-where' })
    expect(parseSandboxQuery({ ...base, where: { source: 'x'.repeat(201) } })).toEqual({
      ok: false,
      reason: 'bad-where',
    })
  })

  it('列名必须像标识符（挡注入）', () => {
    expect(parseSandboxQuery({ ...base, where: { 'source OR 1=1': 'x' } })).toEqual({
      ok: false,
      reason: 'bad-where',
    })
  })

  it('声明了作用域列白名单，就不许按白名单外的列过滤', () => {
    const result = parseSandboxQuery(
      { ...base, where: { fetched_at_us: '1' } },
      [{ table: 'collector_row', columns: ['source', 'payload_json'] }],
    )
    expect(result).toEqual({ ok: false, reason: 'out-of-scope' })
  })
})
