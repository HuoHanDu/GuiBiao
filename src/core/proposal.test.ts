import { describe, expect, it } from 'vitest'
import {
  MAX_WRITE_OPS,
  PROPOSAL_FAILURE_TEXT,
  describeLayoutOps,
  describeWriteOps,
  describeCollectorPlan,
  parseProposal,
  summarizeLayout,
  summarizeWrite,
} from './proposal'
import type { PanelSnapshot, TaskSnapshot } from './proposal'

const tasks = new Map<string, TaskSnapshot>([
  ['task-a', { id: 'task-a', title: '写完这周的周报', done: false, due: '2026-10-25' }],
  ['task-b', { id: 'task-b', title: '整理考研资料', done: true, due: null }],
])
const ids = new Set(tasks.keys())

describe('parseProposal —— 认得出两种提案', () => {
  it('write 提案：勾完成', () => {
    const parsed = parseProposal(
      JSON.stringify({
        kind: 'write',
        operations: [{ op: 'set-task-done', taskId: 'task-a', done: true }],
      }),
      ids,
    )
    expect(parsed.ok).toBe(true)
    if (!parsed.ok) return
    expect(parsed.value.kind).toBe('write')
  })

  it('definition 提案（带 kind 包一层）', () => {
    const parsed = parseProposal(
      JSON.stringify({ kind: 'definition', definition: { id: 'metric-1', type: 'metric' } }),
    )
    expect(parsed.ok).toBe(true)
    if (!parsed.ok) return
    expect(parsed.value.kind).toBe('definition')
  })

  it('老用法：直接贴一份定义（没有 kind）也认', () => {
    const parsed = parseProposal(JSON.stringify({ id: 'list-1', type: 'list', title: '清单' }))
    expect(parsed.ok).toBe(true)
    if (!parsed.ok) return
    expect(parsed.value.kind).toBe('definition')
  })
})

describe('parseProposal —— 该拒绝的都拒绝（这是安全边界）', () => {
  const cases: [string, unknown, keyof typeof PROPOSAL_FAILURE_TEXT][] = [
    ['不是 JSON', '随便一句话', 'not-json'],
    ['不是对象', '[1,2,3]', 'not-object'],
    ['不认识的 kind', { kind: 'delete-everything' }, 'unknown-kind'],
    ['write 但没有操作', { kind: 'write', operations: [] }, 'no-operations'],
    [
      '操作太多',
      {
        kind: 'write',
        operations: Array.from({ length: MAX_WRITE_OPS + 1 }, () => ({
          op: 'create-task',
          title: 'x',
        })),
      },
      'too-many-operations',
    ],
    ['不认识的 op', { kind: 'write', operations: [{ op: 'drop-table' }] }, 'bad-operation'],
    [
      '引用不存在的待办',
      { kind: 'write', operations: [{ op: 'set-task-done', taskId: 'task-zzz', done: true }] },
      'unknown-task',
    ],
    [
      '日期写歪',
      { kind: 'write', operations: [{ op: 'create-task', title: 'x', due: '2026/10/25' }] },
      'bad-date',
    ],
    [
      '日期不真实（2 月 30）',
      { kind: 'write', operations: [{ op: 'create-task', title: 'x', due: '2026-02-30' }] },
      'bad-date',
    ],
    [
      '空标题',
      { kind: 'write', operations: [{ op: 'create-task', title: '   ' }] },
      'empty-title',
    ],
    [
      'update 但什么都没给',
      { kind: 'write', operations: [{ op: 'update-task', taskId: 'task-a' }] },
      'bad-operation',
    ],
    [
      'done 不是布尔',
      { kind: 'write', operations: [{ op: 'set-task-done', taskId: 'task-a', done: 'yes' }] },
      'bad-operation',
    ],
  ]

  for (const [name, input, reason] of cases) {
    it(name, () => {
      const parsed = parseProposal(
        typeof input === 'string' ? input : JSON.stringify(input),
        ids,
      )
      expect(parsed.ok).toBe(false)
      if (parsed.ok) return
      expect(parsed.reason).toBe(reason)
    })
  }

  it('每条失败原因都有中文说法（不会给用户看一个代号）', () => {
    for (const reason of Object.keys(PROPOSAL_FAILURE_TEXT)) {
      expect(PROPOSAL_FAILURE_TEXT[reason as keyof typeof PROPOSAL_FAILURE_TEXT]).not.toBe('')
    }
  })

  it('没有给"已知 id 清单"时不检查引用（粘贴场景可能贴的是别处的东西）', () => {
    const parsed = parseProposal(
      JSON.stringify({
        kind: 'write',
        operations: [{ op: 'set-task-done', taskId: 'task-whatever', done: true }],
      }),
    )
    expect(parsed.ok).toBe(true)
  })
})

describe('describeWriteOps —— 说人话的差异', () => {
  it('勾完成：写成「未完成 → 已完成」，并带上待办标题', () => {
    const diff = describeWriteOps(
      [{ op: 'set-task-done', taskId: 'task-a', done: true }],
      tasks,
    )
    expect(diff.rows).toHaveLength(1)
    expect(diff.rows[0]).toMatchObject({
      subject: '写完这周的周报',
      field: '完成状态',
      before: '未完成',
      after: '已完成',
    })
    expect(diff.headline).toContain('改动 1 条')
  })

  it('取消勾选也能说清（已完成的变回未完成）', () => {
    const diff = describeWriteOps(
      [{ op: 'set-task-done', taskId: 'task-b', done: false }],
      tasks,
    )
    expect(diff.rows[0]).toMatchObject({ before: '已完成', after: '未完成' })
  })

  it('改截止：没有截止 → 有截止', () => {
    const diff = describeWriteOps(
      [{ op: 'update-task', taskId: 'task-b', due: '2026-11-01' }],
      tasks,
    )
    expect(diff.rows[0]).toMatchObject({
      field: '截止',
      before: '没有截止',
      after: '2026-11-01',
    })
  })

  it('一条 update 同时改标题和截止 → 两行', () => {
    const diff = describeWriteOps(
      [{ op: 'update-task', taskId: 'task-a', title: '周报（本周）', due: null }],
      tasks,
    )
    expect(diff.rows).toHaveLength(2)
    expect(diff.rows[0].before).toBe('写完这周的周报')
    expect(diff.rows[1]).toMatchObject({ before: '2026-10-25', after: '没有截止' })
  })

  it('新建：before 是 null（本来没有）', () => {
    const diff = describeWriteOps(
      [{ op: 'create-task', title: '买猫粮', due: '2026-10-21' }],
      tasks,
    )
    expect(diff.rows[0]).toMatchObject({ before: null })
    expect(diff.rows[0].after).toContain('买猫粮')
    expect(diff.headline).toContain('新增 1 条')
  })

  it('序号从 1 开始，跟提案里的顺序一致（确认时好对应）', () => {
    const diff = describeWriteOps(
      [
        { op: 'set-task-done', taskId: 'task-a', done: true },
        { op: 'create-task', title: '新的一条' },
      ],
      tasks,
    )
    expect(diff.rows.map((row) => row.index)).toEqual([1, 2])
  })
})

describe('summarizeWrite —— 一句话总结', () => {
  it('新增 / 勾掉 / 取消 / 修改 都各有说法', () => {
    expect(summarizeWrite([{ op: 'create-task', title: 'x' }])).toContain('新增 1 条')
    expect(summarizeWrite([{ op: 'set-task-done', taskId: 'task-a', done: true }])).toContain(
      '勾掉 1 条',
    )
    expect(summarizeWrite([{ op: 'set-task-done', taskId: 'task-a', done: false }])).toContain(
      '取消勾选 1 条',
    )
    expect(summarizeWrite([{ op: 'update-task', taskId: 'task-a', title: 'y' }])).toContain(
      '修改 1 条',
    )
  })
})
const panels = new Map<string, PanelSnapshot>([
  ['today', { id: 'today', title: '今天' }],
  ['agenda', { id: 'agenda', title: '清单' }],
  ['assistant', { id: 'assistant', title: '功能 · AI' }],
])
const panelIds = new Set(panels.keys())

describe('布局提案：解析', () => {
  it('挪动一个格子', () => {
    const parsed = parseProposal(
      JSON.stringify({
        kind: 'layout',
        operations: [
          { op: 'move-panel', panelId: 'agenda', referencePanelId: 'assistant', direction: 'right' },
        ],
      }),
      undefined,
      panelIds,
    )
    expect(parsed.ok).toBe(true)
    if (!parsed.ok) return
    expect(parsed.value.kind).toBe('layout')
  })

  it('打开一个关掉的格子', () => {
    const parsed = parseProposal(
      JSON.stringify({ kind: 'layout', operations: [{ op: 'open-panel', panelId: 'agenda' }] }),
      undefined,
      panelIds,
    )
    expect(parsed.ok).toBe(true)
  })

  it('方向只能是那五个', () => {
    const parsed = parseProposal(
      JSON.stringify({
        kind: 'layout',
        operations: [
          { op: 'move-panel', panelId: 'agenda', referencePanelId: 'today', direction: 'diagonal' },
        ],
      }),
      undefined,
      panelIds,
    )
    expect(parsed.ok).toBe(false)
    if (parsed.ok) return
    expect(parsed.reason).toBe('unknown-direction')
  })

  it('引用不存在的格子要拒（AI 不许编 id）', () => {
    const parsed = parseProposal(
      JSON.stringify({
        kind: 'layout',
        operations: [
          { op: 'move-panel', panelId: 'ghost', referencePanelId: 'today', direction: 'left' },
        ],
      }),
      undefined,
      panelIds,
    )
    expect(parsed.ok).toBe(false)
    if (parsed.ok) return
    expect(parsed.reason).toBe('unknown-panel')
  })

  it('"把它挪到自己旁边"要拒（没意义）', () => {
    const parsed = parseProposal(
      JSON.stringify({
        kind: 'layout',
        operations: [
          { op: 'move-panel', panelId: 'today', referencePanelId: 'today', direction: 'left' },
        ],
      }),
      undefined,
      panelIds,
    )
    expect(parsed.ok).toBe(false)
  })
})

describe('布局提案：差异说人话', () => {
  it('写成"挪到「功能 · AI」的右边"，不是坐标', () => {
    const diff = describeLayoutOps(
      [
        {
          op: 'move-panel',
          panelId: 'agenda',
          referencePanelId: 'assistant',
          direction: 'right',
        },
      ],
      panels,
    )
    expect(diff.rows[0]).toMatchObject({
      subject: '清单',
      field: '位置',
      before: null,
      after: '挪到「功能 · AI」的右边',
    })
    expect(diff.headline).toContain('挪动 1 个格子')
  })

  it('叠进去说"里面（叠成标签页）"', () => {
    const diff = describeLayoutOps(
      [{ op: 'move-panel', panelId: 'agenda', referencePanelId: 'today', direction: 'within' }],
      panels,
    )
    expect(diff.rows[0].after).toContain('叠成标签页')
  })

  it('打开格子写成"（没有打开）→ 打开到工作台上"', () => {
    const diff = describeLayoutOps([{ op: 'open-panel', panelId: 'agenda' }], panels)
    expect(diff.rows[0]).toMatchObject({ before: '（没有打开）' })
  })

  it('总结一句话', () => {
    expect(
      summarizeLayout([
        { op: 'move-panel', panelId: 'a', referencePanelId: 'b', direction: 'left' },
        { op: 'open-panel', panelId: 'c' },
      ]),
    ).toContain('挪动 1 个')
  })
})

describe('采集计划提案（AI 生成采集器）', () => {
  const good = {
    kind: 'collector',
    collector: {
      name: '示例站',
      url: 'http://127.0.0.1:8123/feed',
      allowHost: '127.0.0.1',
      source: 'demo',
      intervalSeconds: 600,
    },
  }

  it('合法的计划能被解析出来', () => {
    const result = parseProposal(JSON.stringify(good))
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.value.kind).toBe('collector')
    if (result.value.kind !== 'collector') return
    expect(result.value.plan.intervalSeconds).toBe(600)
    expect(result.value.plan.allowHost).toBe('127.0.0.1')
  })

  it('allowHost 与 URL 主机不一致要拒（声明和实际必须一致）', () => {
    const bad = { ...good, collector: { ...good.collector, allowHost: 'evil.example.com' } }
    const result = parseProposal(JSON.stringify(bad))
    expect(result.ok).toBe(false)
  })

  it('间隔太小 / 非 http / 来源标识非法 都要拒', () => {
    for (const patch of [
      { intervalSeconds: 5 },
      { url: 'ftp://127.0.0.1/x' },
      { source: '带空格 的' },
      { name: '' },
    ]) {
      const result = parseProposal(JSON.stringify({ ...good, collector: { ...good.collector, ...patch } }))
      expect(result.ok).toBe(false)
    }
  })

  it('变更卡片的说明里要写清"会连哪个站、多久一次"', () => {
    const text = describeCollectorPlan({
      name: 'x',
      url: 'http://127.0.0.1:8123/feed',
      allowHost: '127.0.0.1',
      source: 'demo',
      intervalSeconds: 600,
    })
      .map((row) => row.label + '：' + row.value)
      .join('｜')
    expect(text).toContain('127.0.0.1')
    expect(text).toContain('每 600 秒')
  })
})
