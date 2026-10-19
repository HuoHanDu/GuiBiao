import { describe, expect, it } from 'vitest'
import { DEFAULT_PANES } from './layout'
import {
  FAILURE_TEXT,
  WORKSPACE_VERSION,
  collectPanelIds,
  parseWorkspace,
  serializeWorkspace,
} from './workspace'

/** 第 5 步起，目录里有两个成员：占位面板与指标卡。 */
const KNOWN = ['pane', 'metric']

/** 造一份"像 dockview 会吐出来的"最小快照。 */
function makeLayout() {
  return {
    grid: {
      root: {
        type: 'branch',
        data: [
          { type: 'leaf', data: { id: 'group-1', views: ['nav'] }, size: 216 },
          { type: 'leaf', data: { id: 'group-2', views: ['today', 'board'] }, size: 800 },
        ],
      },
      width: 1200,
      height: 800,
      orientation: 'HORIZONTAL',
    },
    panels: {
      nav: { id: 'nav', contentComponent: 'pane' },
      today: { id: 'today', contentComponent: 'pane' },
      board: { id: 'board', contentComponent: 'pane' },
    },
  }
}

function makeRaw(overrides: Record<string, unknown> = {}): string {
  return JSON.stringify({
    version: WORKSPACE_VERSION,
    layout: makeLayout(),
    savedAtUs: 1_792_136_373_698_944,
    ...overrides,
  })
}

describe('parseWorkspace —— 读不懂的每一种情况都要有名字', () => {
  it('空 / 只有空白 → empty', () => {
    expect(parseWorkspace(null, KNOWN)).toEqual({ ok: false, reason: 'empty' })
    expect(parseWorkspace(undefined, KNOWN)).toEqual({ ok: false, reason: 'empty' })
    expect(parseWorkspace('   ', KNOWN)).toEqual({ ok: false, reason: 'empty' })
  })

  it('不是合法 JSON → not-json', () => {
    expect(parseWorkspace('{ 这不是 json', KNOWN)).toEqual({ ok: false, reason: 'not-json' })
  })

  it('是 JSON 但不是对象 → not-object', () => {
    expect(parseWorkspace('[1, 2, 3]', KNOWN)).toEqual({ ok: false, reason: 'not-object' })
    expect(parseWorkspace('"hello"', KNOWN)).toEqual({ ok: false, reason: 'not-object' })
  })

  it('格式版本不认识 → unknown-version', () => {
    expect(parseWorkspace(makeRaw({ version: 999 }), KNOWN)).toEqual({
      ok: false,
      reason: 'unknown-version',
    })
    expect(parseWorkspace(makeRaw({ version: '1' }), KNOWN)).toEqual({
      ok: false,
      reason: 'unknown-version',
    })
  })

  it('缺 grid / panels → bad-layout-shape', () => {
    expect(parseWorkspace(makeRaw({ layout: {} }), KNOWN)).toEqual({
      ok: false,
      reason: 'bad-layout-shape',
    })
    expect(parseWorkspace(makeRaw({ layout: { grid: {} } }), KNOWN)).toEqual({
      ok: false,
      reason: 'bad-layout-shape',
    })
  })

  it('引用不存在的面板 → missing-panel', () => {
    const layout = makeLayout()
    layout.grid.root.data[1].data.views = ['today', 'ghost']
    expect(parseWorkspace(makeRaw({ layout }), KNOWN)).toEqual({
      ok: false,
      reason: 'missing-panel',
    })
  })

  it('同一面板 id 出现两次 → duplicate-panel', () => {
    const layout = makeLayout()
    layout.grid.root.data[1].data.views = ['today', 'nav']
    expect(parseWorkspace(makeRaw({ layout }), KNOWN)).toEqual({
      ok: false,
      reason: 'duplicate-panel',
    })
  })

  it('引用没注册的组件（比如沙箱组件还没实现）→ unknown-component', () => {
    const layout = makeLayout()
    layout.panels.today.contentComponent = 'sandbox'
    expect(parseWorkspace(makeRaw({ layout }), KNOWN)).toEqual({
      ok: false,
      reason: 'unknown-component',
    })
  })

  it('每种失败都有一句人话', () => {
    for (const text of Object.values(FAILURE_TEXT)) {
      expect(text.length).toBeGreaterThan(0)
    }
  })
})

describe('parseWorkspace —— 读得懂的时候', () => {
  it('合法快照 → ok，并且面板 id 按格子顺序收齐', () => {
    const result = parseWorkspace(makeRaw(), KNOWN)
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(collectPanelIds(result.workspace.layout.grid.root)).toEqual(['nav', 'today', 'board'])
    expect(result.workspace.savedAtUs).toBe(1_792_136_373_698_944)
  })

  it('savedAtUs 丢了也不致命（当 0）', () => {
    const raw = JSON.stringify({ version: WORKSPACE_VERSION, layout: makeLayout() })
    const result = parseWorkspace(raw, KNOWN)
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.workspace.savedAtUs).toBe(0)
  })

  it('serialize → parse 往返一致', () => {
    const layout = makeLayout()
    const result = parseWorkspace(serializeWorkspace(layout, 42), KNOWN)
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.workspace.layout).toEqual(layout)
    expect(result.workspace.savedAtUs).toBe(42)
  })
})

describe('出厂默认布局自己也要站得住', () => {
  it('id 不重复，并且每个引用都指得到', () => {
    const ids = DEFAULT_PANES.map((pane) => pane.id)
    expect(new Set(ids).size).toBe(ids.length)

    const roots = DEFAULT_PANES.filter((pane) => pane.placement.kind === 'root')
    expect(roots).toHaveLength(1)

    const has = new Set(ids)
    for (const pane of DEFAULT_PANES) {
      if (pane.placement.kind === 'root') continue
      expect(has.has(pane.placement.reference)).toBe(true)
    }
  })

  it('引用必须出现在被引用者**之后**（顺序决定分割点落在哪）', () => {
    const seen = new Set<string>()
    for (const pane of DEFAULT_PANES) {
      if (pane.placement.kind !== 'root') {
        expect(seen.has(pane.placement.reference)).toBe(true)
      }
      seen.add(pane.id)
    }
  })

  it('「功能 · AI」必须排在「清单」前面，否则右栏占不满高度', () => {
    const order = DEFAULT_PANES.map((pane) => pane.id)
    expect(order.indexOf('assistant')).toBeLessThan(order.indexOf('agenda'))
  })

  it('每个面板都声明了已注册的组件', () => {
    for (const pane of DEFAULT_PANES) {
      expect(KNOWN).toContain(pane.component)
    }
  })

  it('左栏不再在停靠树里（外壳改造：导航搬到了 SideRail）', () => {
    // 这条钉住一个决定：导航属于"窗口外壳"，不属于"工作台内容"。
    // 谁把它加回 DEFAULT_PANES，会多出一列空白格子。
    expect(DEFAULT_PANES.map((pane) => pane.id)).not.toContain('nav')
  })
})
