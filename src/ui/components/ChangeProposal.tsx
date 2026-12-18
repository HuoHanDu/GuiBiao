import { useEffect, useRef, useState } from 'react'
import { describeDefinitionChange, groupChanges } from '../../core/change'
import type { DefinitionChange } from '../../core/change'
import { DEFINITION_FAILURE_TEXT, parseDefinition } from '../../core/component'
import type { ComponentDefinition } from '../../core/component'
import {
  PROPOSAL_FAILURE_TEXT,
  describeCollectorPlan,
  describeLayoutOps,
  describeWriteOps,
  parseProposal,
  summarizeLayout,
  summarizeWrite,
} from '../../core/proposal'
import type { CollectorPlanDraft } from '../../core/proposal'
import type {
  LayoutDiff,
  LayoutOp,
  PanelSnapshot,
  TaskSnapshot,
  TaskWriteOp,
  WriteDiff,
  WriteDiffRow,
} from '../../core/proposal'
import { askAiForProposal } from '../../data/ai'
import { loadTaskSnapshots } from '../../data/library'
import * as shell from '../../shell/tauri'
import { CATALOG, knownComponentNames } from './registry'
import type { CardType } from './registry'
import './ComponentEditor.css'

/**
 * **变更卡片**（规格 §6.2）。
 *
 * 流程：提案 → 校验 → **展示 diff** → 你点确认 → 落库 + 重绘。
 * **永远不静默改数据**：AI（或你自己粘贴）产出的东西，不到"你点了确认"这一步不会写库。
 *
 * 提案有两种（M3′ 起）：
 *   · **卡片定义**——新建/修改一张卡（diff 由 `core/change.ts` 算）
 *   · **改数据**——勾完成 / 改标题 / 改截止 / 加一条（diff 由 `core/proposal.ts` 算）
 * 两种都走**同一个**对话框、同一道确认。
 */

type Phase =
  | { kind: 'input' }
  | {
      kind: 'definition'
      definition: ComponentDefinition
      change: DefinitionChange
    }
  | {
      kind: 'write'
      operations: TaskWriteOp[]
      diff: WriteDiff
      tasks: ReadonlyMap<string, TaskSnapshot>
    }
  | {
      kind: 'layout'
      operations: LayoutOp[]
      diff: LayoutDiff
      panels: ReadonlyMap<string, PanelSnapshot>
    }
  | {
      kind: 'collector'
      plan: CollectorPlanDraft
    }

export function ChangeProposal({
  existing,
  placementLabel,
  panels,
  onApply,
  onApplyWrites,
  onApplyLayout,
  onApplyCollector,
  onClose,
  inline = false,
}: {
  /** 现在库里的定义（判断"新建还是修改"要用） */
  existing: Record<string, ComponentDefinition>
  /** 新卡会落到哪一格（说人话，让 user 知道"哪个格子"） */
  placementLabel: string
  onApply: (definition: ComponentDefinition, isNew: boolean) => void
  /** 现在工作台上的格子（布局提案要给模型真实 id，也要在 diff 里显示标题） */
  panels: readonly PanelSnapshot[]
  /** 确认后执行写操作；返回实际执行了几条 */
  onApplyWrites: (operations: readonly TaskWriteOp[], tasks: ReadonlyMap<string, TaskSnapshot>) => Promise<number>
  /** 确认后执行布局操作 */
  onApplyLayout: (operations: readonly LayoutOp[]) => Promise<void>
  /** 确认后新建一条采集计划（内核定时抓） */
  onApplyCollector: (plan: CollectorPlanDraft) => Promise<void>
  onClose: () => void
  /** 嵌在设置窗口时用：不弹模态，就地渲染 */
  inline?: boolean
}) {
  const dialogRef = useRef<HTMLDialogElement | null>(null)
  const [text, setText] = useState('')
  const [problem, setProblem] = useState<string | null>(null)
  const [phase, setPhase] = useState<Phase>({ kind: 'input' })
  const [prompt, setPrompt] = useState('')
  const [asking, setAsking] = useState(false)
  const [applying, setApplying] = useState(false)
  const [aiNote, setAiNote] = useState<string | null>(null)
  /** 当前库里的待办（AI 要真实 id；写提案的 diff 要比对现值） */
  const [tasks, setTasks] = useState<TaskSnapshot[] | null>(null)

  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return
    const handleClose = () => onClose()
    dialog.addEventListener('close', handleClose)
    return () => dialog.removeEventListener('close', handleClose)
  }, [onClose])

  /** 懒加载待办：只有真要生成/复审写提案时才读一次库。 */
  async function ensureTasks(): Promise<TaskSnapshot[]> {
    if (tasks !== null) return tasks
    const loaded = await loadTaskSnapshots()
    setTasks(loaded)
    return loaded
  }

  /** 卡片定义 → 复审阶段。 */
  function reviewDefinition(definition: ComponentDefinition) {
    const before = existing[definition.id] ?? null
    setPhase({
      kind: 'definition',
      definition,
      change: describeDefinitionChange(before, definition),
    })
  }

  /** 布局操作 → 复审阶段（带上格子标题，diff 里说人话）。 */
  function reviewLayout(operations: LayoutOp[]) {
    const map = new Map(panels.map((panel) => [panel.id, panel]))
    setPhase({ kind: 'layout', operations, diff: describeLayoutOps(operations, map), panels: map })
  }

  /** 写操作 → 复审阶段（带上"现在的样子"用来比对）。 */
  function reviewWrite(operations: TaskWriteOp[], snapshots: TaskSnapshot[]) {
    const map = new Map(snapshots.map((task) => [task.id, task]))
    setPhase({ kind: 'write', operations, diff: describeWriteOps(operations, map), tasks: map })
  }

  /** 检查粘贴的提案：校验 + 比对。**不写库**。 */
  async function review() {
    setProblem(null)
    setAiNote(null)

    const snapshots = await ensureTasks()
    const parsed = parseProposal(
      text,
      new Set(snapshots.map((task) => task.id)),
      new Set(panels.map((panel) => panel.id)),
    )
    if (!parsed.ok) {
      setProblem(`提案校验未通过：${PROPOSAL_FAILURE_TEXT[parsed.reason]}`)
      return
    }

    if (parsed.value.kind === 'write') {
      reviewWrite(parsed.value.operations, snapshots)
      return
    }

    if (parsed.value.kind === 'layout') {
      reviewLayout(parsed.value.operations)
      return
    }

    if (parsed.value.kind === 'collector') {
      setPhase({ kind: 'collector', plan: parsed.value.plan })
      return
    }

    // 定义类提案：再过一遍自家的定义校验
    const definition = parseDefinition(JSON.stringify(parsed.value.definition), knownComponentNames())
    if (!definition.ok) {
      setProblem(`卡片定义校验未通过：${DEFINITION_FAILURE_TEXT[definition.reason]}`)
      return
    }
    reviewDefinition(definition.definition)
  }

  /** 让 AI 写一份提案；**它也不落库**，只是送进同一个复审阶段。 */
  async function askAi() {
    if (asking) return
    setAsking(true)
    setProblem(null)
    setAiNote(null)
    try {
      const snapshots = await ensureTasks()
      // 顺带把「库里现在有什么」也告诉模型：它知道真实行数，才更可能写 count 这种真取数，
    // 而不是把数字写死成 static（作者要的"卡片要活"）。
    let library: { counts: { table: string; count: number }[]; openTasks: number | null } = {
      counts: [],
      openTasks: null,
    }
    try {
      const tables = ['task', 'event', 'area', 'component'] as const
      const counts = await Promise.all(tables.map((table) => shell.countRows(table)))
      library = {
        counts: tables.map((table, index) => ({ table, count: counts[index] })),
        openTasks: await shell.countRows('task', 'open'),
      }
    } catch {
      // 读不到行数不影响提案本身
    }
    const result = await askAiForProposal(prompt, snapshots, panels, library)
      if (!result.ok) {
        setProblem(result.reason)
        setAiNote(result.raw === '' ? null : result.raw.slice(0, 240))
        return
      }
      if (result.proposal.kind === 'write') {
        reviewWrite(result.proposal.operations, snapshots)
      } else if (result.proposal.kind === 'layout') {
        reviewLayout(result.proposal.operations)
      } else if (result.proposal.kind === 'collector') {
        setPhase({ kind: 'collector', plan: result.proposal.plan })
      } else {
        reviewDefinition(result.proposal.definition)
      }
    } catch (error) {
      setProblem(error instanceof Error ? error.message : String(error))
    } finally {
      setAsking(false)
    }
  }

  /** 确认：新增一条采集计划（内核定时抓）。 */
  async function confirmCollector() {
    if (phase.kind !== 'collector' || applying) return
    setApplying(true)
    setProblem(null)
    try {
      await onApplyCollector(phase.plan)
      onClose()
    } catch (error) {
      setProblem(error instanceof Error ? error.message : String(error))
    } finally {
      setApplying(false)
    }
  }

  /** 确认：写数据这条路。 */
  async function confirmWrites() {
    if (phase.kind !== 'write' || applying) return
    setApplying(true)
    setProblem(null)
    try {
      await onApplyWrites(phase.operations, phase.tasks)
      onClose()
    } catch (error) {
      setProblem(error instanceof Error ? error.message : String(error))
    } finally {
      setApplying(false)
    }
  }

  /** 确认：布局这条路。 */
  async function confirmLayout() {
    if (phase.kind !== 'layout' || applying) return
    setApplying(true)
    setProblem(null)
    try {
      await onApplyLayout(phase.operations)
      onClose()
    } catch (error) {
      setProblem(error instanceof Error ? error.message : String(error))
    } finally {
      setApplying(false)
    }
  }

  const content = (
    <div className="editor__grid">
      {(!inline || phase.kind !== 'input') && (
        <p className="editor__eyebrow">
          {phase.kind === 'input'
            ? '变更提案 · 输入指令或粘贴提案 JSON'
            : '变更复审 · 确认后方写入本地数据库'}
        </p>
      )}

      {phase.kind === 'definition' ? (
        <ChangeReview
          change={phase.change}
          definition={phase.definition}
          placementLabel={placementLabel}
        />
      ) : phase.kind === 'write' ? (
        <WriteReview operations={phase.operations} diff={phase.diff} />
      ) : phase.kind === 'layout' ? (
        <LayoutReview operations={phase.operations} diff={phase.diff} />
      ) : phase.kind === 'collector' ? (
        <div className="editor__grid">
          <p className="editor__eyebrow">
            新增采集计划 · 确认后将由内核按设定间隔在后台自动执行
          </p>
          {describeCollectorPlan(phase.plan).map((row) => (
            <div key={row.label} className="editor__field">
              <span className="editor__label">{row.label}</span>
              <span className="editor__value">{row.value}</span>
            </div>
          ))}
          <p className="editor__hint">
            采集结果将写入本地数据库；网络请求严格限定于上述主机，认证凭据由内核注入，不向沙箱卡片暴露。
          </p>
        </div>
      ) : (
        <>
          <label className="editor__label" htmlFor="ai-prompt">
            自然语言指令（由 AI 生成变更提案）
          </label>
          <input
            id="ai-prompt"
            className="editor__input"
            placeholder="例如：将「撰写本周工作总结」标记为已完成；或：新建一张统计本月剩余天数的卡片"
            value={prompt}
            onChange={(input) => setPrompt(input.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') void askAi()
            }}
          />
          <div className="editor__readout">
            <span className="editor__hint">
              AI 仅生成变更提案（修改数据、布局或卡片定义），不会直接写入数据库；所有变更均须经下方差异核对并由您确认后生效。
            </span>
          </div>

          {aiNote !== null && <p className="editor__hint">模型原始返回（前 240 字符）：{aiNote}</p>}

          <p className="chooser__section">手动粘贴提案</p>

          <label className="editor__label" htmlFor="proposal-text">
            提案内容（JSON：{'{ kind: "write", operations: [...] }'} 或 {'{ kind: "definition", definition: {...} }'}）
          </label>
          <textarea
            id="proposal-text"
            className="editor__input editor__input--long editor__input--code"
            placeholder={'{\n  "kind": "write",\n  "operations": [\n    { "op": "set-task-done", "taskId": "task-…", "done": true }\n  ]\n}'}
            value={text}
            onChange={(input) => setText(input.target.value)}
          />
        </>
      )}

      {problem !== null && <p className="editor__problem">{problem}</p>}

      <div className="editor__actions">
        {phase.kind === 'input' ? (
          <>
            <button
              className="editor__button editor__button--primary"
              type="button"
              disabled={asking || prompt.trim() === ''}
              onClick={() => void askAi()}
            >
              {asking ? '生成中…' : '生成提案'}
            </button>
            <button
              className="editor__button"
              type="button"
              disabled={text.trim() === ''}
              onClick={() => void review()}
            >
              校验提案
            </button>
            {!inline && (
              <button className="editor__button" type="button" onClick={onClose}>
                取消
              </button>
            )}
          </>
        ) : phase.kind === 'write' ? (
          <>
            <button
              className="editor__button editor__button--primary"
              type="button"
              disabled={applying || phase.operations.length === 0}
              onClick={() => void confirmWrites()}
            >
              {applying ? '执行中…' : `确认执行（${phase.operations.length} 项）`}
            </button>
            <button className="editor__button" type="button" onClick={() => setPhase({ kind: 'input' })}>
              返回编辑
            </button>
            {!inline && (
              <button className="editor__button" type="button" onClick={onClose}>
                取消
              </button>
            )}
          </>
        ) : phase.kind === 'layout' ? (
          <>
            <button
              className="editor__button editor__button--primary"
              type="button"
              disabled={applying || phase.operations.length === 0}
              onClick={() => void confirmLayout()}
            >
              {applying ? '应用中…' : `确认应用（${phase.operations.length} 项）`}
            </button>
            <button className="editor__button" type="button" onClick={() => setPhase({ kind: 'input' })}>
              返回编辑
            </button>
            {!inline && (
              <button className="editor__button" type="button" onClick={onClose}>
                取消
              </button>
            )}
          </>
        ) : phase.kind === 'collector' ? (
          <>
            <button
              className="editor__button editor__button--primary"
              type="button"
              disabled={applying}
              onClick={() => void confirmCollector()}
            >
              {applying ? '添加中…' : '确认添加采集计划'}
            </button>
            <button className="editor__button" type="button" onClick={() => setPhase({ kind: 'input' })}>
              返回编辑
            </button>
            {!inline && (
              <button className="editor__button" type="button" onClick={onClose}>
                取消
              </button>
            )}
          </>
        ) : (
          <>
            <button
              className="editor__button editor__button--primary"
              type="button"
              disabled={phase.change.kind === 'noop'}
              onClick={() => onApply(phase.definition, phase.change.kind === 'create')}
            >
              {phase.change.kind === 'create' ? '确认创建卡片' : '确认应用更改'}
            </button>
            <button className="editor__button" type="button" onClick={() => setPhase({ kind: 'input' })}>
              返回编辑
            </button>
            {!inline && (
              <button className="editor__button" type="button" onClick={onClose}>
                取消
              </button>
            )}
          </>
        )}
      </div>
    </div>
  )

  if (inline) {
    return (
      <div className="settings__pane" aria-label="变更提案">
        {content}
      </div>
    )
  }

  return (
    <dialog
      className="editor"
      aria-label="变更提案"
      ref={(node) => {
        dialogRef.current = node
        if (node !== null && !node.open) node.showModal()
      }}
    >
      {content}
    </dialog>
  )
}

/** 差异的通用画法：一行一条"旧值 → 新值"（写提案与布局提案共用）。 */
function DiffRows({ title, rows }: { title: string; rows: WriteDiffRow[] }) {
  return (
    <div className="change__group">
      <p className="change__groupTitle">{title}</p>
      {rows.map((row) => (
        <p key={`${row.index}-${row.field}`} className="change__row">
          <span className="change__label">
            {row.index}. {row.subject} · {row.field}
          </span>
          <span className="change__from">{row.before ?? '（无）'}</span>
          <span className="change__arrow">→</span>
          <span className="change__to">{row.after}</span>
        </p>
      ))}
    </div>
  )
}

/** 写提案的复审：一行一条"旧值 → 新值"。 */
function WriteReview({
  operations,
  diff,
}: {
  operations: readonly TaskWriteOp[]
  diff: WriteDiff
}) {
  return (
    <>
      <p className="editor__label">变更摘要</p>
      <p className="editor__value">
        {summarizeWrite(operations)}（{diff.headline}）
      </p>

      <DiffRows title="待办事项" rows={diff.rows} />

      <div className="editor__readout">
        <span className="editor__hint">确认后将写入本地数据库并触发自动同步。</span>
      </div>
    </>
  )
}

/** 布局提案的复审：说"把谁挪到谁的哪边"，不显示坐标。 */
function LayoutReview({ operations, diff }: { operations: readonly LayoutOp[]; diff: LayoutDiff }) {
  return (
    <>
      <p className="editor__label">变更摘要</p>
      <p className="editor__value">
        {summarizeLayout(operations)}（{diff.headline}）
      </p>

      <DiffRows title="工作台布局" rows={diff.rows} />

      <div className="editor__readout">
        <span className="editor__hint">
          确认后将应用工作台布局调整并触发自动同步，后续仍可通过拖拽标签页随时调整。
        </span>
      </div>
    </>
  )
}

/** 卡片定义提案的复审：一块一块（标题 / 取数 / 参数 / 样式），每条写"旧 → 新"。 */
function ChangeReview({
  change,
  definition,
  placementLabel,
}: {
  change: DefinitionChange
  definition: ComponentDefinition
  placementLabel: string
}) {
  const kindTitle = CATALOG[definition.type as CardType]?.title ?? definition.type

  return (
    <>
      <p className="editor__label">变更摘要</p>
      <p className="editor__value">
        {change.kind === 'create'
          ? `新建${kindTitle}「${definition.title ?? definition.id}」，放置于 ${placementLabel}`
          : `就地更新${kindTitle}「${definition.title ?? definition.id}」（面板位置保持不变）`}
      </p>

      {change.kind === 'noop' ? (
        <p className="editor__hint">与当前配置完全一致，无待确认变更。</p>
      ) : (
        groupChanges(change).map((group) => (
          <div key={group.group} className="change__group">
            <p className="change__groupTitle">{group.group}</p>
            {group.fields.map((field) => (
              <p key={`${group.group}-${field.label}`} className="change__row">
                <span className="change__label">{field.label}</span>
                <span className="change__from">{field.before ?? '（无）'}</span>
                <span className="change__arrow">→</span>
                <span className="change__to">{field.after ?? '（移除）'}</span>
              </p>
            ))}
          </div>
        ))
      )}

      <div className="editor__readout">
        <span className="editor__hint">
          确认后将写入本地数据库并触发自动同步。组件标识：<code>{definition.id}</code>
        </span>
      </div>
    </>
  )
}
