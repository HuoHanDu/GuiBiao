import { describe, expect, it } from 'vitest'
import {
  PLACEMENT_KINDS,
  PLACEMENT_LABELS,
  describePlacement,
  makePlacement,
  toDockPosition,
} from './layout'

const titleOf = (id: string) => ({ today: '今天', nav: '导航' })[id] ?? id

describe('新建卡片的落点（D-108）', () => {
  it('三种落点都能造出来', () => {
    expect(makePlacement('stack', 'today')).toEqual({ kind: 'stack', reference: 'today' })
    expect(makePlacement('right-of', 'today')).toEqual({ kind: 'right-of', reference: 'today' })
    expect(makePlacement('below', 'today')).toEqual({ kind: 'below', reference: 'today' })
  })

  it('落点翻译成 dockview 的 position（这层翻译只做一次）', () => {
    expect(toDockPosition({ kind: 'stack', reference: 'today' })).toEqual({
      referencePanel: 'today',
      direction: 'within',
    })
    expect(toDockPosition({ kind: 'right-of', reference: 'nav' })).toEqual({
      referencePanel: 'nav',
      direction: 'right',
    })
    expect(toDockPosition({ kind: 'below', reference: 'today' })).toEqual({
      referencePanel: 'today',
      direction: 'below',
    })
  })

  it('每一种都有中文说法（不许出现没标签的选项）', () => {
    for (const kind of PLACEMENT_KINDS) {
      expect(PLACEMENT_LABELS[kind].length).toBeGreaterThan(0)
    }
    expect(Object.keys(PLACEMENT_LABELS)).toHaveLength(PLACEMENT_KINDS.length)
  })

  it('描述里带上面板标题（人会拿它确认自己选对了）', () => {
    expect(describePlacement({ kind: 'stack', reference: 'today' }, titleOf)).toContain('「今天」')
    expect(describePlacement({ kind: 'right-of', reference: 'nav' }, titleOf)).toContain('右边新开一栏')
    expect(describePlacement({ kind: 'below', reference: 'today' }, titleOf)).toContain('下面新开一行')
  })
})
