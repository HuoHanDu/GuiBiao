import { useEffect, useRef, useState } from 'react'
import type { ComponentDefinition, CountableTable, DataBinding } from '../../core/component'
import { DEFINITION_FAILURE_TEXT, EXPR_MAX_LENGTH, parseDefinition } from '../../core/component'
import { evaluateExpression, typeName } from '../../core/expr'
import { useInstanceStore } from '../state'
import { CATALOG, knownComponentNames } from './registry'
import './ComponentEditor.css'

/**
 * 「添加/编辑组件」入口（M1′ 第一件事，规格 §17 D-107 记下的"最烦的一件事"）。
 *
 * 它是一个**校准面板**，不是营销弹窗：左边标签、右边控件，底下一条**实时读数**——
 * 你一边写表达式，它一边告诉你"现在算出来是多少"或"第几个字符错了"。
 * 后者正是第 6 步那个求值器的用处：错误在**保存之前**就能看见。
 *
 * 用原生 `<dialog>`：焦点管理、Esc 关闭、背景遮罩都是浏览器自带的（V-4 键盘可达）。
 */

const KIND_LABELS: Record<DataBinding['kind'], string> = {
  static: '静态值',
  count: '本地表行数',
  'days-until': '距离某个日期',
  expr: '表达式',
}

const TABLES: CountableTable[] = ['area', 'task', 'event', 'component']

type Draft = {
  title: string
  label: string
  kind: DataBinding['kind']
  unit: string
  staticValue: string
  table: CountableTable
  date: string
  source: string
}

function draftFrom(definition: ComponentDefinition): Draft {
  const binding = definition.data[0]
  const label = (definition.props as { label?: string }).label ?? ''
  const base: Draft = {
    title: definition.title ?? CATALOG[definition.type].title,
    label,
    kind: binding?.kind ?? 'static',
    unit: '',
    staticValue: '0',
    table: 'task',
    date: '',
    source: '',
  }

  switch (binding?.kind) {
    case 'static':
      return { ...base, unit: binding.unit ?? '', staticValue: String(binding.value) }
    case 'count':
      return { ...base, table: binding.table }
    case 'days-until':
      return { ...base, unit: '天', date: binding.date }
    case 'expr':
      return { ...base, unit: binding.unit ?? '', source: binding.source }
    default:
      return base
  }
}

/** 把表单里的字符串转回取数声明。`error` 表示还差东西没填。 */
function bindingFrom(draft: Draft): DataBinding | { error: string } {
  switch (draft.kind) {
    case 'static': {
      const parsed = Number(draft.staticValue)
      if (draft.staticValue.trim() === '' || Number.isNaN(parsed)) return { error: '静态值要填个数字' }
      return { kind: 'static', value: parsed, ...(draft.unit ? { unit: draft.unit } : {}) }
    }
    case 'count':
      return { kind: 'count', table: draft.table }
    case 'days-until':
      if (draft.date.trim() === '') return { error: '日期要填，形如 2026-12-26' }
      return { kind: 'days-until', date: draft.date }
    case 'expr':
      if (draft.source.trim() === '') return { error: '表达式不能是空的' }
      if (draft.source.length > EXPR_MAX_LENGTH) return { error: `表达式太长了（上限 ${EXPR_MAX_LENGTH} 字）` }
      return { kind: 'expr', source: draft.source, ...(draft.unit ? { unit: draft.unit } : {}) }
  }
}

export function ComponentEditor({
  definitionId,
  onClose,
  onSaved,
  onDeleted,
}: {
  definitionId: string
  onClose: () => void
  /** 存好之后：外壳要把格子的标签文字也跟着改 */
  onSaved: (definition: ComponentDefinition) => void
  /** 删掉之后：外壳要把这个格子也关掉 */
  onDeleted: (id: string) => void
}) {
  const definition = useInstanceStore((state) => state.definitions[definitionId])
  const upsert = useInstanceStore((state) => state.upsert)
  const remove = useInstanceStore((state) => state.remove)

  const dialogRef = useRef<HTMLDialogElement | null>(null)
  const [draft, setDraft] = useState<Draft | null>(null)
  const [message, setMessage] = useState<string | null>(null)

  // 打开时把定义抄进草稿（编辑的是副本，点保存才写回去）
  useEffect(() => {
    if (definition) {
      setDraft(draftFrom(definition))
      setMessage(null)
    }
  }, [definitionId, definition])

  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return
    // Esc 或点遮罩由浏览器触发 close 事件——统一从这里收口
    const handleClose = () => onClose()
    dialog.addEventListener('close', handleClose)
    return () => dialog.removeEventListener('close', handleClose)
  }, [onClose])

  if (!definition) {
    // 定义没了（比如刚被删掉）：这个面板自己关掉
    return null
  }

  const spec = CATALOG[definition.type]
  const live =
    draft !== null && draft.kind === 'expr' && draft.source.trim() !== ''
      ? evaluateExpression(draft.source)
      : null

  function save() {
    if (!definition || draft === null) return

    const binding = bindingFrom(draft)
    if ('error' in binding) {
      setMessage(binding.error)
      return
    }

    const next: ComponentDefinition = {
      ...definition,
      title: draft.title.trim() === '' ? spec.title : draft.title.trim(),
      props: { ...(definition.props as Record<string, unknown>), label: draft.label.trim() },
      data: [binding],
    }

    // 落库前**再过一遍 core 的校验**——它是定义格式的唯一裁判
    const checked = parseDefinition(JSON.stringify(next), knownComponentNames())
    if (!checked.ok) {
      setMessage(DEFINITION_FAILURE_TEXT[checked.reason])
      return
    }

    upsert(checked.definition)
    onSaved(checked.definition)
    onClose()
  }

  function removeCard() {
    if (!definition) return
    remove(definition.id)
    onDeleted(definition.id)
  }

  return (
    <dialog
      className="editor"
      aria-label="编辑组件"
      ref={(node) => {
        dialogRef.current = node
        // 在**节点挂上来的这一刻**就打开：比"等 effect 再开"可靠（effect 可能抢在节点之前跑）
        if (node !== null && !node.open) node.showModal()
      }}
    >
      {draft !== null && (
      <div className="editor__grid">
        <p className="editor__eyebrow">
          编辑组件 · {spec.title} · {definition.id}
        </p>

        <label className="editor__label" htmlFor="editor-title">
          标签名
        </label>
        <input
          id="editor-title"
          className="editor__input"
          value={draft.title}
          onChange={(event) => setDraft({ ...draft, title: event.target.value })}
        />

        <label className="editor__label" htmlFor="editor-props-label">
          卡片上写什么
        </label>
        <input
          id="editor-props-label"
          className="editor__input"
          value={draft.label}
          onChange={(event) => setDraft({ ...draft, label: event.target.value })}
        />

        <label className="editor__label" htmlFor="editor-kind">
          取数方式
        </label>
        <select
          id="editor-kind"
          className="editor__input"
          value={draft.kind}
          onChange={(event) => setDraft({ ...draft, kind: event.target.value as Draft['kind'] })}
        >
          {Object.entries(KIND_LABELS).map(([kind, text]) => (
            <option key={kind} value={kind}>
              {text}
            </option>
          ))}
        </select>

        {draft.kind === 'static' && (
          <>
            <label className="editor__label" htmlFor="editor-value">
              数值
            </label>
            <input
              id="editor-value"
              className="editor__input"
              inputMode="decimal"
              value={draft.staticValue}
              onChange={(event) => setDraft({ ...draft, staticValue: event.target.value })}
            />
          </>
        )}

        {draft.kind === 'count' && (
          <>
            <label className="editor__label" htmlFor="editor-table">
              数哪张表
            </label>
            <select
              id="editor-table"
              className="editor__input"
              value={draft.table}
              onChange={(event) => setDraft({ ...draft, table: event.target.value as CountableTable })}
            >
              {TABLES.map((table) => (
                <option key={table} value={table}>
                  {table}
                </option>
              ))}
            </select>
          </>
        )}

        {draft.kind === 'days-until' && (
          <>
            <label className="editor__label" htmlFor="editor-date">
              哪一天
            </label>
            <input
              id="editor-date"
              className="editor__input"
              placeholder="2026-12-26"
              value={draft.date}
              onChange={(event) => setDraft({ ...draft, date: event.target.value })}
            />
          </>
        )}

        {draft.kind === 'expr' && (
          <>
            <label className="editor__label" htmlFor="editor-source">
              表达式
            </label>
            <input
              id="editor-source"
              className="editor__input editor__input--code"
              spellCheck={false}
              value={draft.source}
              onChange={(event) => setDraft({ ...draft, source: event.target.value })}
            />
          </>
        )}

        <label className="editor__label" htmlFor="editor-unit">
          单位
        </label>
        <input
          id="editor-unit"
          className="editor__input"
          placeholder="天 / 条 / 个（可空）"
          value={draft.unit}
          onChange={(event) => setDraft({ ...draft, unit: event.target.value })}
        />

        <div className="editor__readout">
          {live === null ? (
            <span className="editor__hint">
              表达式支持 {Object.keys(KIND_LABELS).length} 种取数方式；白名单里的函数可以点「测一下」。
            </span>
          ) : live.ok ? (
            <span className="editor__ok">
              现在算出来：{String(live.value)}
              {typeof live.value === 'number' ? '' : `（${typeName(live.value)}，指标卡只显示数字）`}
            </span>
          ) : (
            <span className="editor__bad">{live.message}</span>
          )}
        </div>

        {message !== null && <p className="editor__problem">{message}</p>}

        <div className="editor__actions">
          <button className="editor__button editor__button--danger" type="button" onClick={removeCard}>
            删除这张卡
          </button>
          <button
            className="editor__button editor__button--primary"
            type="button"
            onClick={save}
            disabled={live !== null && !live.ok}
          >
            保存
          </button>
          <button className="editor__button" type="button" onClick={onClose}>
            取消
          </button>
        </div>
      </div>
      )}
    </dialog>
  )
}
