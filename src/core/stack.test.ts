import { describe, expect, it } from 'vitest'
import {
  STACK_FAILURE_TEXT,
  STACK_MAX_CHILDREN,
  STACK_MIN_SIZE,
  childAsDefinition,
  createStackChild,
  parseStackChildren,
} from './stack'

const text = (id: string, box = { x: 0, y: 0, w: 100, h: 20 }) => ({
  id,
  kind: 'text',
  box,
  props: { text: 'hi' },
  data: [],
})

describe('parseStackChildren —— 复合卡片的子块', () => {
  it('正常的一份：通过，并保留每块的 props / data', () => {
    const parsed = parseStackChildren([
      { id: 'c1', kind: 'sandbox', box: { x: 0, y: 0, w: 50, h: 40 }, props: { html: '<p>A</p>' }, data: [{ kind: 'count', table: 'task' }] },
      text('c2'),
    ])
    expect(parsed.ok).toBe(true)
    if (!parsed.ok) return
    expect(parsed.children).toHaveLength(2)
    expect(parsed.children[0].data[0]).toEqual({ kind: 'count', table: 'task' })
  })

  it('越界的几何被**夹回**合法范围（不是整份拒绝）', () => {
    const parsed = parseStackChildren([text('c1', { x: -20, y: 130, w: 200, h: 1 })])
    expect(parsed.ok).toBe(true)
    if (!parsed.ok) return
    const box = parsed.children[0].box
    expect(box.x).toBeGreaterThanOrEqual(0)
    expect(box.y).toBeLessThanOrEqual(100 - box.h)
    expect(box.w).toBeLessThanOrEqual(100)
    expect(box.h).toBeGreaterThanOrEqual(STACK_MIN_SIZE)
  })

  it('结构性问题整份拒绝', () => {
    const cases: [unknown, keyof typeof STACK_FAILURE_TEXT][] = [
      ['不是数组', 'not-array'],
      [Array.from({ length: STACK_MAX_CHILDREN + 1 }, (_, index) => text(`c${index}`)), 'too-many'],
      [[{ kind: 'text', box: { x: 0, y: 0, w: 10, h: 10 }, props: {} }], 'bad-child'], // 没有 id
      [[text('c1'), text('c1')], 'bad-child'], // id 重复
      [[{ id: 'c1', kind: 'nope', box: { x: 0, y: 0, w: 10, h: 10 }, props: {} }], 'bad-kind'],
      [[{ id: 'c1', kind: 'text', box: { x: 0, y: 0 }, props: {} }], 'bad-box'],
      [[{ id: 'c1', kind: 'text', props: {} }], 'bad-box'], // 没有 box
    ]
    for (const [input, reason] of cases) {
      const parsed = parseStackChildren(input)
      expect(parsed.ok).toBe(false)
      if (parsed.ok) continue
      expect(parsed.reason).toBe(reason)
    }
  })

  it('每条失败原因都有中文说法', () => {
    for (const reason of Object.keys(STACK_FAILURE_TEXT)) {
      expect(STACK_FAILURE_TEXT[reason as keyof typeof STACK_FAILURE_TEXT]).not.toBe('')
    }
  })

  it('空白 id 也拒（不然渲染时 key 会撞）', () => {
    expect(parseStackChildren([text('   ')]).ok).toBe(false)
  })
})

describe('createStackChild / childAsDefinition', () => {
  it('新块有默认几何，且能直接变成一份"假装独立"的定义', () => {
    const child = createStackChild('sandbox', 'c9')
    expect(child.box.w).toBeGreaterThan(0)
    const definition = childAsDefinition('stack-1', child)
    expect(definition.id).toBe('stack-1/c9')
    expect(definition.type).toBe('sandbox')
  })
})
describe('块级外观（这一块所占区域的背景/透明度）', () => {
  it('合法的背景/透明度会被保留', () => {
    const parsed = parseStackChildren([
      { id: 'c1', kind: 'text', box: { x: 0, y: 0, w: 10, h: 10 }, props: {}, style: { background: 'sunken', opacity: '0.6' } },
    ])
    expect(parsed.ok).toBe(true)
    if (!parsed.ok) return
    expect(parsed.children[0].style).toEqual({ background: 'sunken', opacity: '0.6' })
  })

  it('写歪的值当没写（不让脏值进库）', () => {
    const parsed = parseStackChildren([
      { id: 'c1', kind: 'text', box: { x: 0, y: 0, w: 10, h: 10 }, props: {}, style: { background: '#fff', opacity: '9' } },
    ])
    expect(parsed.ok).toBe(true)
    if (!parsed.ok) return
    expect(parsed.children[0].style).toBeUndefined()
  })
})