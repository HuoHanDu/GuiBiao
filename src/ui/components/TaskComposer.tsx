import { useEffect, useRef, useState } from 'react'
import { formatLocalDate } from '../../core/dates'
import { addTask, editTask } from '../../data/tasks'
import { useInstanceStore } from '../state'
import './ComponentEditor.css'

/** 这个对话框接的两种活：新建一条，或改一条。 */
export type TaskComposerTask =
  | { kind: 'new' }
  | { kind: 'edit'; id: string; title: string; dueAtUs: number | null }

/** 微秒时间戳 → `<input type="date">` 要的 `YYYY-MM-DD`。 */
function dateInputValue(dueAtUs: number | null): string {
  if (dueAtUs === null) return ''
  return formatLocalDate(new Date(Math.round(dueAtUs / 1000)))
}

/** `2026-12-26` → 本地当天 0 点的**微秒**时间戳（和库里其他时间列一个量级）。 */
function dueAtUsFromInput(value: string): number | null {
  if (value === '') return null
  const [year, month, day] = value.split('-').map(Number)
  if (!year || !month || !day) return null
  return new Date(year, month - 1, day).getTime() * 1000
}

/**
 * 「＋ 待办」/「改这一条」共用的对话框（M1′ 写入闭环）。
 *
 * 为什么放在外壳而不是卡片里：**写入是外壳的事**（组件只发意图，见 `CardIntent`）。
 * 这里点"加/存"是用户自己的意图，所以不弹二次确认——需要确认的是 **AI 提议**的写入（规格 §6.2）。
 *
 * 日期用原生 `<input type="date">`：值形如 `2026-12-26`，提交时转成**整数微秒**存库
 * （旧项目教训：时间不要用 ISO 文本存）。
 */
export function TaskComposer({ task, onClose, inline = false }: { task: TaskComposerTask; onClose: () => void; inline?: boolean }) {
  const dialogRef = useRef<HTMLDialogElement | null>(null)
  const editing = task.kind === 'edit'
  const [title, setTitle] = useState(editing ? task.title : '')
  const [date, setDate] = useState(editing ? dateInputValue(task.dueAtUs) : '')
  const [message, setMessage] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return
    const handleClose = () => onClose()
    dialog.addEventListener('close', handleClose)
    return () => dialog.removeEventListener('close', handleClose)
  }, [onClose])

  async function save() {
    if (busy) return
    setMessage(null)
    setNotice(null)
    setBusy(true)
    try {
      const dueAtUs = dueAtUsFromInput(date)
      if (task.kind === 'edit') await editTask(task.id, title, dueAtUs)
      else await addTask(title, dueAtUs)

      // 写成功 → 让所有卡片重取一次（一起更新）
      useInstanceStore.getState().bumpRefresh()
      if (inline && task.kind === 'new') {
        setTitle('')
        setDate('')
        setNotice('待办已添加至本地数据库。')
      } else {
        onClose()
      }
    } catch (error) {
      setMessage(error instanceof Error ? error.message : String(error))
    } finally {
      setBusy(false)
    }
  }

  const content = (
    <div className="editor__grid">
      {!inline && <p className="editor__eyebrow">{editing ? '编辑待办' : '新建待办'}</p>}

      <label className="editor__label" htmlFor="task-title">
        待办标题
      </label>
      <input
        id="task-title"
        className="editor__input"
        placeholder="例如：撰写本周工作总结"
        value={title}
        autoFocus={!inline}
        onChange={(event) => {
          setTitle(event.target.value)
          setNotice(null)
        }}
        onKeyDown={(event) => {
          if (event.key === 'Enter') void save()
        }}
      />

      <label className="editor__label" htmlFor="task-due">
        截止日期（可选）
      </label>
      <input
        id="task-due"
        className="editor__input"
        type="date"
        value={date}
        onChange={(event) => {
          setDate(event.target.value)
          setNotice(null)
        }}
      />

      <div className="editor__readout">
        <span className="editor__hint">
          截止日期将以微秒级时间戳写入本地数据库，以确保排序与筛选准确。
        </span>
      </div>

      {notice !== null && <p className="editor__ok">{notice}</p>}
      {message !== null && <p className="editor__problem">{message}</p>}

      <div className="editor__actions">
        <button
          className="editor__button editor__button--primary"
          type="button"
          onClick={() => void save()}
          disabled={busy || title.trim() === ''}
        >
          {busy ? '保存中…' : editing ? '保存更改' : '添加待办'}
        </button>
        {!inline && (
          <button className="editor__button" type="button" onClick={onClose}>
            取消
          </button>
        )}
      </div>
    </div>
  )

  if (inline) {
    return (
      <div className="settings__pane" aria-label={editing ? '编辑待办' : '新建待办'}>
        {content}
      </div>
    )
  }

  return (
    <dialog
      className="editor"
      aria-label={editing ? '编辑待办' : '新建待办'}
      ref={(node) => {
        dialogRef.current = node
        if (node !== null && !node.open) node.showModal()
      }}
    >
      {content}
    </dialog>
  )
}
