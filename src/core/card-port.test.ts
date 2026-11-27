import { describe, expect, it } from 'vitest'
import { CARD_PORT_FORMAT, CARD_PORT_MAX_CHARS, exportCard, importCard, newCardId } from './card-port'
import type { ComponentDefinition } from './component'

const card: ComponentDefinition = {
  id: 'text-abc12345',
  type: 'text',
  title: '示例卡',
  props: { text: '你好' },
  data: [],
  version: 1,
}

describe('exportCard / importCard 往返', () => {
  it('导出再导入：内容一致，但 id 换成新的', () => {
    const result = importCard(exportCard(card))
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.definition.id).not.toBe(card.id)
    expect(result.definition.id.startsWith('text-')).toBe(true)
    expect(result.definition.type).toBe('text')
    expect(result.definition.title).toBe('示例卡')
    expect(result.definition.props).toEqual({ text: '你好' })
  })

  it('导出文本带格式信封，人可读', () => {
    const text = exportCard(card)
    expect(text).toContain(CARD_PORT_FORMAT)
    expect(text).toContain('\n  ')
    expect(JSON.parse(text).definition.title).toBe('示例卡')
  })

  it('裸定义（没有信封）也能导入', () => {
    const result = importCard(JSON.stringify(card))
    expect(result.ok).toBe(true)
  })

  it('标题过长会被截断', () => {
    const result = importCard(JSON.stringify({ ...card, title: 'x'.repeat(200) }))
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.definition.title?.length).toBe(80)
  })
})

describe('importCard 拒绝坏输入', () => {
  it('空文本', () => {
    expect(importCard('   ').ok).toBe(false)
  })

  it('不是 JSON', () => {
    expect(importCard('{oops').ok).toBe(false)
  })

  it('顶层不是对象', () => {
    expect(importCard('[1,2]').ok).toBe(false)
  })

  it('未知类型', () => {
    const result = importCard(JSON.stringify({ type: 'virus', props: {} }))
    expect(result.ok).toBe(false)
  })

  it('缺 props', () => {
    const result = importCard(JSON.stringify({ type: 'text' }))
    expect(result.ok).toBe(false)
  })

  it('data 不是数组', () => {
    const result = importCard(JSON.stringify({ type: 'text', props: {}, data: 'x' }))
    expect(result.ok).toBe(false)
  })

  it('超过体积上限', () => {
    const result = importCard('x'.repeat(CARD_PORT_MAX_CHARS + 1))
    expect(result.ok).toBe(false)
  })
})

describe('newCardId', () => {
  it('带类型前缀，且两次不同', () => {
    const a = newCardId('metric')
    const b = newCardId('metric')
    expect(a.startsWith('metric-')).toBe(true)
    expect(a).not.toBe(b)
  })
})
