import { useEffect, useRef, useState } from 'react'
import { describeDefinitionChange, groupChanges } from '../../core/change'
import type { DefinitionChange } from '../../core/change'
import { DEFINITION_FAILURE_TEXT, parseDefinition } from '../../core/component'
import type { ComponentDefinition } from '../../core/component'
import { CATALOG, knownComponentNames } from './registry'
import type { CardType } from './registry'
import './ComponentEditor.css'

/**
 * **变更卡片**（规格 §6.2）。
 *
 * 流程：提案（JSON）→ 校验 → **展示 diff** → 你点确认 → 落库 + 重绘。
 * **永远不静默改数据**：AI（或你自己粘贴）产出的东西，不到"你点了确认"这一步不会写库。
 *
 * 这一版还没有接 AI —— 提案靠粘贴。但**这条路将来不用改**：
 * AI 的产出同样是 `ComponentDefinition` JSON，走的就是这个对话框。
 */

type Phase =
  | { kind: 'input' }
  | { kind: 'review'; definition: ComponentDefinition; change: DefinitionChange }

export function ChangeProposal({
  existing,
  placementLabel,
  onApply,
  onClose,
}: {
  /** 现在库里的定义（判断"新建还是修改"要用） */
  existing: Record<string, ComponentDefinition>
  /** 新卡会落到哪一格（说人话，让 user 知道"哪个格子"） */
  placementLabel: string
  onApply: (definition: ComponentDefinition, isNew: boolean) => void
  onClose: () => void
}) {
  const dialogRef = useRef<HTMLDialogElement | null>(null)
  const [text, setText] = useState('')
  const [problem, setProblem] = useState<string | null>(null)
  const [phase, setPhase] = useState<Phase>({ kind: 'input' })

  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return
    const handleClose = () => onClose()
    dialog.addEventListener('close', handleClose)
    return () => dialog.removeEventListener('close', handleClose)
  }, [onClose])

  /** 检查提案：校验 + 比对。**不写库**。 */
  function review() {
    setProblem(null)
    const parsed = parseDefinition(text, knownComponentNames())
    if (!parsed.ok) {
      setProblem(`这份提案用不了：${DEFINITION_FAILURE_TEXT[parsed.reason]}`)
      setPhase({ kind: 'input' })
      return
    }
    const definition = parsed.definition
    const before = existing[definition.id] ?? null
    const change = describeDefinitionChange(before, definition)
    setPhase({ kind: 'review', definition, change })
  }

  return (
    <dialog
      className="editor"
      aria-label="变更卡片"
      ref={(node) => {
        dialogRef.current = node
        if (node !== null && !node.open) node.showModal()
      }}
    >
      <div className="editor__grid">
        <p className="editor__eyebrow">
          {phase.kind === 'review' ? '变更卡片 · 确认之后才会落库' : '变更卡片 · 粘贴一份组件定义'}
        </p>

        {phase.kind === 'review' ? (
          <ChangeReview
            change={phase.change}
            definition={phase.definition}
            placementLabel={placementLabel}
          />
        ) : (
          <>
            <label className="editor__label" htmlFor="proposal-text">
              提案（一段 JSON：{'{ id, type, title, props, data, version }'}）
            </label>
            <textarea
              id="proposal-text"
              className="editor__input editor__input--long editor__input--code"
              placeholder={'{\n  "id": "list-mine",\n  "type": "list",\n  "title": "我的待办",\n  "props": { "label": "待办" },\n  "data": [{ "kind": "query", "table": "task", "filter": "open", "limit": 10 }],\n  "version": 1\n}'}
              value={text}
              onChange={(input) => setText(input.target.value)}
            />
            <div className="editor__readout">
              <span className="editor__hint">
                这是将来 **AI 的产出走同一条路**：AI 写出的定义也长这样，也在这里给你看一眼再落库。
                现在还没有接 AI，所以靠粘贴。
              </span>
            </div>
          </>
        )}

        {problem !== null && <p className="editor__problem">{problem}</p>}

        <div className="editor__actions">
          {phase.kind === 'input' ? (
            <>
              <button
                className="editor__button editor__button--primary"
                type="button"
                disabled={text.trim() === ''}
                onClick={review}
              >
                检查提案
              </button>
              <button className="editor__button" type="button" onClick={onClose}>
                取消
              </button>
            </>
          ) : (
            <>
              <button
                className="editor__button editor__button--primary"
                type="button"
                disabled={phase.change.kind === 'noop'}
                onClick={() => onApply(phase.definition, phase.change.kind === 'create')}
              >
                {phase.change.kind === 'create' ? '确认，创建这张卡' : '确认，应用改动'}
              </button>
              <button
                className="editor__button"
                type="button"
                onClick={() => {
                  setPhase({ kind: 'input' })
                  setProblem(null)
                }}
              >
                返回改提案
              </button>
              <button className="editor__button" type="button" onClick={onClose}>
                取消
              </button>
            </>
          )}
        </div>
      </div>
    </dialog>
  )
}

/** diff 的展示：一块一块（标题 / 取数 / 参数 / 样式），每条写"旧 → 新"。 */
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
      <p className="editor__label">会变成什么</p>
      <p className="editor__value">
        {change.kind === 'create'
          ? `新${kindTitle}卡「${definition.title ?? definition.id}」会加到 ${placementLabel}`
          : `${kindTitle}卡「${definition.title ?? definition.id}」就地更新（格子不动）`}
      </p>

      {change.kind === 'noop' ? (
        <p className="editor__hint">和现在一模一样，没有需要确认的改动。</p>
      ) : (
        groupChanges(change).map((group) => (
          <div key={group.group} className="change__group">
            <p className="change__groupTitle">{group.group}</p>
            {group.fields.map((field) => (
              <p key={`${group.group}-${field.label}`} className="change__row">
                <span className="change__label">{field.label}</span>
                <span className="change__from">{field.before ?? '（本来没有）'}</span>
                <span className="change__arrow">→</span>
                <span className="change__to">{field.after ?? '（删掉）'}</span>
              </p>
            ))}
          </div>
        ))
      )}

      <div className="editor__readout">
        <span className="editor__hint">
          确认之后才会写进本机库（并且会自动同步上去）。这份提案的 id 是 <code>{definition.id}</code>。
        </span>
      </div>
    </>
  )
}
