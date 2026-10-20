import { describe, expect, it } from 'vitest'
import { ALL_COMPONENT_TYPES, DEFINITION_VERSION, parseDefinition } from './component'
import type { ComponentDefinition } from './component'
import { EXPAND_FAILURE_TEXT, canExpandToStack, expandToStack } from './template'
import { parseStackChildren } from './stack'

const metric: ComponentDefinition = {
  id: 'metric-1',
  type: 'metric',
  title: '任务数',
  props: { label: '还没完成的' },
  data: [{ kind: 'count', table: 'task' }],
  version: DEFINITION_VERSION,
}

describe('expandToStack —— 成品卡展开成原子块', () => {
  it('指标卡 → 文本(标签) + 数字(带取数) [+ 来源]', () => {
    const result = expandToStack(metric)
    expect(result.ok).toBe(true)
    if (!result.ok) return

    expect(result.definition.type).toBe('stack')
    expect(result.definition.id).toBe('metric-1') // 就地变身，格子不用重建
    expect(result.definition.title).toBe('任务数')
    expect(result.definition.data).toEqual([]) // 取数搬到子块上了

    const children = (result.definition.props as { children: unknown[] }).children
    expect(children.length).toBeGreaterThanOrEqual(2)
    const kinds = (children as { kind: string }[]).map((item) => item.kind)
    expect(kinds).toContain('text')
    expect(kinds).toContain('value')

    // **取数不能丢**：数字块必须带着原来那条声明
    const valueChild = (children as { kind: string; data: unknown[] }[]).find(
      (item) => item.kind === 'value',
    )
    expect(valueChild?.data).toEqual([{ kind: 'count', table: 'task' }])
  })

  it('展开结果仍然能过 core 的校验（否则界面上会"被跳过"）', () => {
    const result = expandToStack(metric)
    expect(result.ok).toBe(true)
    if (!result.ok) return
    const parsed = parseDefinition(JSON.stringify(result.definition), ALL_COMPONENT_TYPES)
    expect(parsed.ok).toBe(true)
    // 子块也要过复合卡片自己的校验
    const children = (result.definition.props as { children: unknown }).children
    expect(parseStackChildren(children).ok).toBe(true)
  })

  it('进度卡 → 有进度条，且满格值跟着原卡走', () => {
    const progress: ComponentDefinition = {
      id: 'progress-1',
      type: 'progress',
      title: '进度',
      props: { label: '本月', max: 30 },
      data: [{ kind: 'expr', source: '7' }],
      version: DEFINITION_VERSION,
    }
    const result = expandToStack(progress)
    expect(result.ok).toBe(true)
    if (!result.ok) return
    const children = (result.definition.props as { children: { kind: string; props: Record<string, unknown> }[] }).children
    const bar = children.find((child) => child.kind === 'bar')
    expect(bar?.props.max).toBe(30)
  })

  it('文本卡 → 一块文本，内容原样保留', () => {
    const text: ComponentDefinition = {
      id: 'text-1',
      type: 'text',
      title: '随手记',
      props: { text: '第一行\n第二行' },
      data: [],
      version: DEFINITION_VERSION,
    }
    const result = expandToStack(text)
    expect(result.ok).toBe(true)
    if (!result.ok) return
    const children = (result.definition.props as { children: { kind: string; props: Record<string, unknown> }[] }).children
    expect(children).toHaveLength(1)
    expect(children[0].props.text).toBe('第一行\n第二行')
  })

  it('整体样式（zoom/对齐/字体）跟着带过去', () => {
    const styled: ComponentDefinition = { ...metric, style: { zoom: '1.15', align: 'center' } }
    const result = expandToStack(styled)
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.definition.style).toEqual({ zoom: '1.15', align: 'center' })
  })

  it('不该展开的要有话说，而不是硬凑', () => {
    const table: ComponentDefinition = {
      id: 'table-1',
      type: 'table',
      title: '明细表',
      props: {},
      data: [{ kind: 'query', table: 'task', limit: 10 }],
      version: DEFINITION_VERSION,
    }
    const tableResult = expandToStack(table)
    expect(tableResult.ok).toBe(false)
    if (tableResult.ok) return
    expect(tableResult.reason).toBe('not-expandable')

    const stackResult = expandToStack({ ...metric, type: 'stack', props: { children: [] } })
    expect(stackResult.ok).toBe(false)
    if (stackResult.ok) return
    expect(stackResult.reason).toBe('already-stack')

    expect(EXPAND_FAILURE_TEXT['not-expandable']).not.toBe('')
  })

  it('canExpandToStack 与 expandToStack 结论一致（界面用前者决定菜单项）', () => {
    expect(canExpandToStack(metric)).toBe(true)
    expect(
      canExpandToStack({
        id: 'calendar-1',
        type: 'calendar',
        title: '日历',
        props: {},
        data: [],
        version: DEFINITION_VERSION,
      }),
    ).toBe(false)
  })
})
