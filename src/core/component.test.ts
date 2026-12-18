import { describe, expect, it } from 'vitest'
import {
  ALL_COMPONENT_TYPES,
  DEFINITION_FAILURE_TEXT,
  DEFINITION_VERSION,
  createDefaultDefinition,
  SANDBOX_MAX_CHARS,
  parseDefinition,
  withQuerySort,
  withQueryRange,
} from './component'
import type { ComponentType, DataBinding } from './component'
import type { StackProps } from './stack'

/** 目录里现在的成员（与 core/catalog.ts 的 CARD_TYPES 对齐）。 */
const KNOWN = ['pane', 'sandbox', 'stack', 'text']
const CARD_TYPES: ComponentType[] = ['sandbox', 'stack', 'text']

function raw(overrides: Record<string, unknown> = {}): string {
  return JSON.stringify({
    id: 'text-1',
    type: 'text',
    title: '便签',
    props: { text: '你好' },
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
    expect(parseDefinition(raw({ type: 'metric' }), KNOWN)).toEqual({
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
    expect(result.definition.id).toBe('text-1')
    expect(result.definition.type).toBe('text')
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

describe('query 取数（M1′：一份查询）', () => {
  function withQuery(binding: unknown): string {
    return raw({ type: 'text', data: [binding] })
  }

  it('合法查询原样通过', () => {
    const result = parseDefinition(
      withQuery({ kind: 'query', table: 'task', filter: 'open', orderBy: 'due_at_us', limit: 20 }),
      KNOWN,
    )
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.definition.data).toEqual([
      { kind: 'query', table: 'task', filter: 'open', orderBy: 'due_at_us', limit: 20 },
    ])
  })

  it('倒序 / 不排序 / 指定列都认', () => {
    const result = parseDefinition(
      withQuery({
        kind: 'query',
        table: 'task',
        columns: ['id', 'title'],
        orderBy: null,
        descending: true,
        limit: 5,
      }),
      KNOWN,
    )
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.definition.data).toEqual([
      { kind: 'query', table: 'task', columns: ['id', 'title'], orderBy: null, descending: true, limit: 5 },
    ])
  })

  it('形状不对的要被挡住（表 / 列 / 条数 / 类型）', () => {
    const bad = [
      { kind: 'query', table: 'secrets' }, // 表不在白名单
      { kind: 'query', table: 'task', columns: 'title' }, // 列不是数组
      { kind: 'query', table: 'task', columns: ['title', 42] }, // 列不是字符串
      { kind: 'query', table: 'task', columns: new Array(13).fill('title') }, // 列太多
      { kind: 'query', table: 'task', limit: 0 }, // 条数 < 1
      { kind: 'query', table: 'task', limit: 501 }, // 条数超上限
      { kind: 'query', table: 'task', limit: 2.5 }, // 条数不是整数
      { kind: 'query', table: 'task', descending: 'yes' }, // 倒序不是布尔
    ]
    for (const binding of bad) {
      expect(parseDefinition(withQuery(binding), KNOWN)).toEqual({
        ok: false,
        reason: 'unknown-binding',
      })
    }
  })

  it('列名对不对**不在这里管**（那是 Rust 白名单的事），这里只校验形状', () => {
    const result = parseDefinition(withQuery({ kind: 'query', table: 'task', orderBy: '随便写的' }), KNOWN)
    expect(result.ok).toBe(true)
  })
})

describe('目录里每个类型的出厂定义都站得住', () => {
  it('createDefaultDefinition 造出来的定义都能通过校验', () => {
    for (const type of CARD_TYPES) {
      const definition = createDefaultDefinition(type, `${type}-1`)
      const result = parseDefinition(JSON.stringify(definition), KNOWN)
      expect(result.ok, `${type} 的出厂定义没通过：${result.ok ? '' : result.reason}`).toBe(true)
      expect(definition.type).toBe(type)
      expect(definition.version).toBe(DEFINITION_VERSION)
    }
  })

  it('该取数的取数、不该取数的不取数', () => {
    // 沙箱出厂带一条 count（"能立刻看见东西"）；文本与复合卡片自己不取数
    expect(createDefaultDefinition('sandbox', 'a').data).toHaveLength(1)
    expect(createDefaultDefinition('text', 'b').data).toHaveLength(0)
    expect(createDefaultDefinition('stack', 'c').data).toHaveLength(0)
    expect(createDefaultDefinition('pane', 'd').data).toHaveLength(0)
  })

  it('沙箱的出厂 html 不是空白（新建不该是一张白卡）', () => {
    const definition = createDefaultDefinition('sandbox', 'e')
    const html = (definition.props as { html: string }).html
    expect(html.trim().length).toBeGreaterThan(0)
    expect(html).toContain('gbRender')
  })

  it('文本组件的出厂内容是给人写字的（不是空白）', () => {
    const definition = createDefaultDefinition('text', 'f')
    expect(String((definition.props as { text: string }).text).length).toBeGreaterThan(0)
  })

  it('复合卡片的出厂示例是「文本 ＋ 沙箱」两块', () => {
    const definition = createDefaultDefinition('stack', 'g')
    const children = (definition.props as StackProps).children
    expect(children.map((child) => child.kind)).toEqual(['text', 'sandbox'])
  })
})

describe('withQuerySort —— 视图里的临时排序（不进定义）', () => {
  const query: DataBinding = {
    kind: 'query',
    table: 'task',
    filter: 'open',
    orderBy: 'due_at_us',
    limit: 20,
  }

  it('给 query 叠上排序：正序 / 倒序', () => {
    expect(withQuerySort(query, { column: 'title', descending: false })).toEqual({
      ...query,
      orderBy: 'title',
      descending: false,
    })
    expect(withQuerySort(query, { column: 'title', descending: true })).toEqual({
      ...query,
      orderBy: 'title',
      descending: true,
    })
  })

  it('不改原对象（纯函数）', () => {
    const before = JSON.stringify(query)
    withQuerySort(query, { column: 'priority', descending: true })
    expect(JSON.stringify(query)).toBe(before)
  })

  it('没有排序时原样返回同一个对象', () => {
    expect(withQuerySort(query, null)).toBe(query)
    expect(withQuerySort(query, undefined)).toBe(query)
  })

  it('非 query 的取数声明不受影响', () => {
    const expr: DataBinding = { kind: 'expr', source: '1 + 1' }
    expect(withQuerySort(expr, { column: 'title', descending: true })).toBe(expr)
  })
})

describe('withQueryRange —— 时间窗口（日历翻月，也不进定义）', () => {
  const query: DataBinding = {
    kind: 'query',
    table: 'task',
    filter: 'open',
    orderBy: 'due_at_us',
    limit: 200,
    rangeColumn: 'due_at_us',
  }
  const october = { column: 'due_at_us', fromUs: 1_790_000_000_000_000, toUs: 1_792_000_000_000_000 }

  it('声明了开窗列才叠窗口', () => {
    const withWindow = withQueryRange(query, october)
    expect(withWindow).toEqual({ ...query, range: october })
  })

  it('开窗列对不上就不动（防止把窗口叠到别的列上）', () => {
    expect(withQueryRange(query, { ...october, column: 'created_at_us' })).toBe(query)
  })

  it('没声明开窗列的查询不受影响', () => {
    const plain: DataBinding = { kind: 'query', table: 'task' }
    expect(withQueryRange(plain, october)).toBe(plain)
  })

  it('不改原对象；没有窗口时原样返回', () => {
    const before = JSON.stringify(query)
    withQueryRange(query, october)
    expect(JSON.stringify(query)).toBe(before)
    expect(withQueryRange(query, null)).toBe(query)
  })

  it('窗口**不会被存进定义**（解析时丢掉 range）', () => {
    const raw = JSON.stringify({
      id: 'text-1',
      type: 'text',
      props: { text: '这个月' },
      data: [{ ...query, range: october }],
      version: DEFINITION_VERSION,
    })
    const result = parseDefinition(raw, KNOWN)
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.definition.data[0]).toEqual(query)
    expect('range' in (result.definition.data[0] as object)).toBe(false)
  })
})
describe('沙箱组件（M4′）：定义校验', () => {
  const ok = (props: Record<string, unknown>) =>
    parseDefinition(
      JSON.stringify({ id: 'sandbox-1', type: 'sandbox', props, data: [], version: DEFINITION_VERSION }),
      ALL_COMPONENT_TYPES,
    )

  it('sandbox 已经在类型清单里（目录与校验要一致）', () => {
    expect(ALL_COMPONENT_TYPES).toContain('sandbox')
  })

  it('有 html 就通过，css 可以没有', () => {
    expect(ok({ html: '<p>hi</p>' }).ok).toBe(true)
  })

  it('html 空 / 不是字符串 → 结构不对', () => {
    expect(ok({ html: '' }).ok).toBe(false)
    expect(ok({ html: '   ' }).ok).toBe(false)
    expect(ok({ html: 42 }).ok).toBe(false)
    expect(ok({}).ok).toBe(false)
  })

  it('html 太大 → too-big（体积上限是为了别让同步背着大内容）', () => {
    const huge = 'x'.repeat(SANDBOX_MAX_CHARS + 1)
    const result = ok({ html: huge })
    expect(result.ok).toBe(false)
    if (result.ok) return
    expect(result.reason).toBe('too-big')
  })

  it('css 不是字符串 → 结构不对；css 太大 → too-big', () => {
    expect(ok({ html: '<p>x</p>', css: 1 }).ok).toBe(false)
    const result = ok({ html: '<p>x</p>', css: 'y'.repeat(SANDBOX_MAX_CHARS + 1) })
    expect(result.ok).toBe(false)
    if (result.ok) return
    expect(result.reason).toBe('too-big')
  })

  it('出厂默认定义能过自己的校验（不然"新建"就建不出来）', () => {
    const definition = createDefaultDefinition('sandbox', 'sandbox-abc12345')
    const parsed = parseDefinition(JSON.stringify(definition), ALL_COMPONENT_TYPES)
    expect(parsed.ok).toBe(true)
  })
})
describe('count 取数的命名过滤（"未完成待办数"靠它才能写出来）', () => {
  const build = (data: unknown) =>
    parseDefinition(
      JSON.stringify({
        id: 'text-x',
        type: 'text',
        title: '测试',
        props: {},
        data: [data],
        version: DEFINITION_VERSION,
      }),
      ALL_COMPONENT_TYPES,
    )

  it('task + open 通过', () => {
    expect(build({ kind: 'count', table: 'task', filter: 'open' }).ok).toBe(true)
  })

  it('过滤与表不搭就拒绝（task 没有 upcoming）', () => {
    expect(build({ kind: 'count', table: 'task', filter: 'upcoming' }).ok).toBe(false)
    expect(build({ kind: 'count', table: 'event', filter: 'open' }).ok).toBe(false)
  })

  it('不认识的表/过滤一律拒绝', () => {
    expect(build({ kind: 'count', table: 'nope' }).ok).toBe(false)
    expect(build({ kind: 'count', table: 'task', filter: 'whatever' }).ok).toBe(false)
  })
})

describe('ratio 取数（占比）', () => {
  const build = (data: unknown) =>
    parseDefinition(
      JSON.stringify({
        id: 'text-x',
        type: 'text',
        title: '占比',
        props: {},
        data: [data],
        version: DEFINITION_VERSION,
      }),
      ALL_COMPONENT_TYPES,
    )

  it('两端都合法 → 通过，且默认是百分比', () => {
    const result = build({
      kind: 'ratio',
      numerator: { table: 'task', filter: 'open' },
      denominator: { table: 'task' },
    })
    expect(result.ok).toBe(true)
  })

  it('任何一端不合法 → 整条作废（不让半条声明进库）', () => {
    expect(build({ kind: 'ratio', numerator: { table: 'task', filter: 'open' } }).ok).toBe(false)
    expect(
      build({ kind: 'ratio', numerator: { table: 'nope' }, denominator: { table: 'task' } }).ok,
    ).toBe(false)
    expect(
      build({
        kind: 'ratio',
        numerator: { table: 'task', filter: 'upcoming' },
        denominator: { table: 'task' },
      }).ok,
    ).toBe(false)
  })
})


describe('sum 取数（某一列求和）', () => {
  const build = (data: unknown) =>
    parseDefinition(
      JSON.stringify({
        id: 'text-x',
        type: 'text',
        title: '求和',
        props: {},
        data: [data],
        version: DEFINITION_VERSION,
      }),
      ALL_COMPONENT_TYPES,
    )

  it('合法列名通过', () => {
    expect(build({ kind: 'sum', table: 'task', column: 'priority' }).ok).toBe(true)
    expect(build({ kind: 'sum', table: 'task', column: 'priority', filter: 'open' }).ok).toBe(true)
  })

  it('列名非法（注入/大写/空格）一律拒绝', () => {
    expect(build({ kind: 'sum', table: 'task', column: 'priority; DROP TABLE task' }).ok).toBe(
      false,
    )
    expect(build({ kind: 'sum', table: 'task', column: 'Priority' }).ok).toBe(false)
    expect(build({ kind: 'sum', table: 'task', column: '' }).ok).toBe(false)
    expect(build({ kind: 'sum', table: 'task', column: 42 }).ok).toBe(false)
  })

  it('过滤与表不搭也拒绝', () => {
    expect(build({ kind: 'sum', table: 'task', column: 'priority', filter: 'upcoming' }).ok).toBe(
      false,
    )
  })
})

describe('复合卡片（stack）：parseDefinition 保留规范化结果并校验子块', () => {
  it('越界几何和非法块级 style 在 parseDefinition 结果里真正被规范化', () => {
    const raw = JSON.stringify({
      id: 'stack-norm',
      type: 'stack',
      props: {
        children: [
          {
            id: 'c1',
            kind: 'text',
            box: { x: -10, y: 120, w: 150, h: 1 },
            props: { text: 'hello' },
            data: [],
            style: { background: '#ff0000', opacity: '99' },
          },
        ],
      },
      data: [],
      version: DEFINITION_VERSION,
    })
    const parsed = parseDefinition(raw, ALL_COMPONENT_TYPES)
    expect(parsed.ok).toBe(true)
    if (!parsed.ok) return
    const child = (parsed.definition.props as StackProps).children[0]
    expect(child.box.x).toBe(0)
    expect(child.box.w).toBe(100)
    expect(child.box.h).toBeGreaterThanOrEqual(4)
    expect(child.style).toBeUndefined()
  })

  it('复合卡片内嵌沙箱子块超过 64 KiB 或含非法 data 绑定时被拒绝', () => {
    const hugeChild = JSON.stringify({
      id: 'stack-huge',
      type: 'stack',
      props: {
        children: [
          {
            id: 'c1',
            kind: 'sandbox',
            box: { x: 0, y: 0, w: 100, h: 100 },
            props: { html: 'x'.repeat(SANDBOX_MAX_CHARS + 1) },
            data: [],
          },
        ],
      },
      data: [],
      version: DEFINITION_VERSION,
    })
    expect(parseDefinition(hugeChild, ALL_COMPONENT_TYPES)).toEqual({ ok: false, reason: 'too-big' })

    const badBinding = JSON.stringify({
      id: 'stack-bad-data',
      type: 'stack',
      props: {
        children: [
          {
            id: 'c1',
            kind: 'sandbox',
            box: { x: 0, y: 0, w: 100, h: 100 },
            props: { html: '<p>ok</p>' },
            data: [{ kind: 'bogus' }],
          },
        ],
      },
      data: [],
      version: DEFINITION_VERSION,
    })
    expect(parseDefinition(badBinding, ALL_COMPONENT_TYPES)).toEqual({
      ok: false,
      reason: 'unknown-binding',
    })
  })
})
