import { describe, expect, it } from 'vitest'
import { DEFINITION_VERSION, createDefaultDefinition } from './component'
import type { ComponentDefinition } from './component'
import {
  describeBinding,
  describeDefinitionChange,
  groupChanges,
  summarizeChange,
} from './change'

/** 造一份"现状"：一张最简单的文本卡（不取数）。 */
function current(): ComponentDefinition {
  return createDefaultDefinition('text', 'text-1')
}

/** 造一份"带一条 days-until 取数"的文本卡（"换表达式"那条用例的起点）。 */
function withDaysUntil(): ComponentDefinition {
  return {
    id: 'text-1',
    type: 'text',
    title: '文本',
    props: { text: '距离考研' },
    data: [{ kind: 'days-until', date: '2026-12-26' }],
    version: DEFINITION_VERSION,
  }
}

const KIND_TEXT: Record<string, string> = { sandbox: '沙箱', stack: '复合', text: '文本' }
const kindLabel = (kind: string) => KIND_TEXT[kind] ?? kind

describe('describeDefinitionChange —— 新建', () => {
  it('本来是 null：每样东西都是"从无到有"', () => {
    const change = describeDefinitionChange(null, createDefaultDefinition('sandbox', 'sandbox-1'))
    expect(change.kind).toBe('create')
    expect(change.id).toBe('sandbox-1')
    // 新建时 before 全是 null
    expect(change.fields.every((field) => field.before === null)).toBe(true)
    // 标题、取数、参数都要出现
    const groups = new Set(change.fields.map((field) => field.group))
    expect(groups.has('标题')).toBe(true)
    expect(groups.has('取数')).toBe(true)
    expect(groups.has('参数')).toBe(true)
  })

  it('新建沙箱卡时，取数那条要写出"数哪张表几行"', () => {
    const change = describeDefinitionChange(null, createDefaultDefinition('sandbox', 'sandbox-1'))
    const dataField = change.fields.find((field) => field.group === '取数')
    expect(dataField?.after).toContain('task')
    expect(dataField?.after).toContain('数一数')
  })
})

describe('describeDefinitionChange —— 修改', () => {
  it('一模一样 → noop（界面据此不让点确认）', () => {
    const before = current()
    const change = describeDefinitionChange(before, { ...before })
    expect(change.kind).toBe('noop')
    expect(change.fields).toHaveLength(0)
  })

  it('只改文本内容 → 只有一行差异，且写得明白', () => {
    const before = current()
    const original = (before.props as { text: string }).text
    const after: ComponentDefinition = {
      ...before,
      props: { ...(before.props as object), text: '换了内容' },
    }
    const change = describeDefinitionChange(before, after)
    expect(change.kind).toBe('update')
    expect(change.fields).toHaveLength(1)
    expect(change.fields[0]).toMatchObject({
      group: '参数',
      label: '内容',
      before: original,
      after: '换了内容',
    })
  })

  it('换表达式 → 取数那行给出"旧串 → 新串"（不是一坨 JSON）', () => {
    const before = withDaysUntil()
    const after: ComponentDefinition = {
      ...before,
      data: [{ kind: 'expr', source: "days_between(now(), date('2027-01-01'))", unit: '天' }],
    }
    const change = describeDefinitionChange(before, after)
    const dataField = change.fields.find((field) => field.group === '取数')
    expect(dataField?.before).toContain('距离 2026-12-26 还有几天')
    expect(dataField?.after).toContain('表达式 days_between')
    expect(dataField?.after).toContain('2027-01-01')
  })

  it('查询的过滤名翻成人话（不是 all/open 这种代号）', () => {
    const before: ComponentDefinition = {
      ...current(),
      data: [{ kind: 'query', table: 'task', filter: 'open', orderBy: 'due_at_us', limit: 20 }],
    }
    const after: ComponentDefinition = {
      ...before,
      data: [{ kind: 'query', table: 'task', filter: 'done', orderBy: 'due_at_us', limit: 5 }],
    }
    const change = describeDefinitionChange(before, after)
    const dataField = change.fields.find((field) => field.group === '取数')
    expect(dataField?.before).toContain('还没完成的')
    expect(dataField?.after).toContain('已完成的')
    expect(dataField?.after).toContain('最多 5 行')
  })

  it('加一条取数声明 / 删一条都能体现（条数变了）', () => {
    const before: ComponentDefinition = { ...current(), data: [] }
    const after: ComponentDefinition = { ...before, data: [{ kind: 'static', value: 1 }] }
    const change = describeDefinitionChange(before, after)
    const dataField = change.fields.find((field) => field.group === '取数')
    expect(dataField).toMatchObject({ before: null, after: '静态值 1' })
  })

  it('样式变化会单独列一行', () => {
    const before = current()
    const after: ComponentDefinition = { ...before, style: { '--gb-accent': '#000' } }
    const change = describeDefinitionChange(before, after)
    expect(change.fields.some((field) => field.group === '样式')).toBe(true)
  })

  it('字段顺序稳定（同样的输入，diff 顺序不变——界面不该来回跳）', () => {
    const before = current()
    const after: ComponentDefinition = {
      ...before,
      title: '新的名字',
      style: { a: '1' },
      props: { ...(before.props as object), text: '新内容' },
    }
    const once = describeDefinitionChange(before, after).fields.map((field) => field.label)
    const twice = describeDefinitionChange(before, { ...after }).fields.map((field) => field.label)
    expect(once).toEqual(twice)
  })
})

describe('describeBinding —— 一条取数声明的中文', () => {
  it('五种取数都有自己的说法', () => {
    expect(describeBinding({ kind: 'static', value: 3.5, unit: '天' })).toContain('静态值 3.5')
    expect(describeBinding({ kind: 'count', table: 'task' })).toContain('task')
    expect(describeBinding({ kind: 'days-until', date: '2026-12-26' })).toContain('2026-12-26')
    expect(describeBinding({ kind: 'expr', source: '1 + 1' })).toContain('1 + 1')
    expect(
      describeBinding({ kind: 'query', table: 'event', filter: 'upcoming', rangeColumn: 'start_at_us' }),
    ).toContain('还没结束的日程')
  })

  it('查询不排序时说"不排序"，开窗时说"开时间窗"', () => {
    const text = describeBinding({
      kind: 'query',
      table: 'task',
      orderBy: null,
      rangeColumn: 'due_at_us',
    })
    expect(text).toContain('不排序')
    expect(text).toContain('开时间窗')
  })
})

describe('groupChanges / summarizeChange —— 给界面用的整理', () => {
  it('按"标题 → 取数 → 参数 → 样式"排序', () => {
    const before = current()
    const after: ComponentDefinition = {
      ...before,
      title: '改名',
      style: { a: '1' },
      data: [{ kind: 'expr', source: '1', unit: '天' }],
      props: { text: '新' },
    }
    const groups = groupChanges(describeDefinitionChange(before, after)).map((item) => item.group)
    expect(groups).toEqual(['标题', '取数', '参数', '样式'])
  })

  it('一句话总结说清"新建还是修改、几处变化"', () => {
    const created = describeDefinitionChange(null, createDefaultDefinition('sandbox', 'sandbox-9'))
    expect(summarizeChange(created, kindLabel)).toContain('新建')
    expect(summarizeChange(created, kindLabel)).toContain('沙箱')

    const noop = describeDefinitionChange(current(), current())
    expect(summarizeChange(noop, kindLabel)).toContain('一模一样')
  })
})

describe('防守：脏输入不该把界面弄崩', () => {
  it('props 不是对象时也能比（只报差异，不抛异常）', () => {
    const before: ComponentDefinition = { ...current(), props: {} }
    const after: ComponentDefinition = {
      id: before.id,
      type: 'text',
      title: 'x',
      props: { text: 'y' },
      data: [],
      version: DEFINITION_VERSION,
    }
    expect(() => describeDefinitionChange(before, after)).not.toThrow()
  })
})

describe('复合卡片的 diff —— 说"几块、都是什么"，不甩 JSON', () => {
  const stackDefinition = (children: unknown[]) =>
    ({
      id: 'stack-1',
      type: 'stack',
      title: '复合卡片',
      props: { children },
      data: [],
      version: DEFINITION_VERSION,
    }) as ComponentDefinition

  const block = (id: string, kind: string) => ({
    id,
    kind,
    box: { x: 0, y: 0, w: 10, h: 10 },
    props: {},
    data: [],
  })

  it('新建复合卡片时，diff 里是「3 块：文本 / 沙箱组件 / 文本」而不是一大串 JSON', () => {
    const change = describeDefinitionChange(
      null,
      stackDefinition([block('a', 'text'), block('b', 'sandbox'), block('c', 'text')]),
    )
    const row = change.fields.find((field) => field.label === '这张卡的块')
    expect(row?.after).toBe('3 块：文本 / 沙箱组件 / 文本')
    // 整个 diff 里不该出现 children 的 JSON 片段
    // （注意：这里要检查**字段值本身**，不能检查 JSON.stringify 的结果——
    //  转义后 `"box"` 会变成 `\"box\"`，那样的断言会永远通过，等于没测）
    const raw = change.fields.map((field) => `${field.before ?? ''}${field.after ?? ''}`).join('|')
    expect(raw).not.toContain('"box"')
    expect(raw).not.toContain('"kind"')
    // 也不该再多出一行叫 children 的行
    expect(change.fields.some((field) => field.label === 'children')).toBe(false)
  })

  it('块数量变了也能看出来', () => {
    const before = stackDefinition([block('a', 'text')])
    const after = stackDefinition([block('a', 'text'), block('b', 'sandbox')])
    const change = describeDefinitionChange(before, after)
    const row = change.fields.find((field) => field.label === '这张卡的块')
    expect(row?.before).toBe('1 块：文本')
    expect(row?.after).toBe('2 块：文本 / 沙箱组件')
  })
})
