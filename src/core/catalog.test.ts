import { describe, expect, it } from 'vitest'
import { ALL_COMPONENT_TYPES } from './component'
import { CARD_TYPES, STACKABLE_TYPES } from './catalog'
import { STACK_LEAF_KINDS } from './stack'
import { DEFINITION_SPEC } from '../data/ai'
import { CATALOG, CARD_TYPES as UI_TYPES } from '../ui/components/registry'

describe('类型清单只有一处（防止再次漂移）', () => {
  it('ALL_COMPONENT_TYPES = pane + 卡片类型', () => {
    expect([...ALL_COMPONENT_TYPES]).toEqual(['pane', ...CARD_TYPES])
  })

  it('复合卡片的子块清单是派生出来的（不是手抄）', () => {
    expect([...STACK_LEAF_KINDS]).toEqual([...STACKABLE_TYPES])
    expect(STACK_LEAF_KINDS).not.toContain('stack')
  })

  it('目录（CATALOG）与类型清单一一对应', () => {
    expect(Object.keys(CATALOG).sort()).toEqual([...UI_TYPES].sort())
  })

  it('每种类型都出现在给模型的说明书里', () => {
    for (const type of CARD_TYPES) expect(DEFINITION_SPEC).toContain(type)
  })
})