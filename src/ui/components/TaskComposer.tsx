import { useEffect, useRef, useState } from 'react'
import { addTask } from '../../data/tasks'
import { useInstanceStore } from '../state'
import './ComponentEditor.css'

/**
 * 「＋ 待办」：录入一条待办（M1′ 写入闭环的入口）。
 *
 * 为什么放在外壳而不是列表组件里：**写入是外壳的事**（组件只发意图读 data）。
 * 这里点"加"是用户自己的意图，所以不弹二次确认——需要确认的是 **AI 提议**的写入（规格 §6.2）。
 *
 * 日期用原生 `<input type="date">`：值形如 `2026-12-26`，提交时转成**整数微秒**存库
 * （旧项目教训：时间不要用 ISO 文本存）。
 */
export function TaskComposer({ onClose }: { onClose: () => void }) {
  const dialogRef = useRef<HTMLDialogElement | null>(null)
  const [title, setTitle] = useState('')
  const [date, setDate] = useState('')
  const [message, setMessage] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return
    const handleClose = () => onClose()
    dialog.addEventListener('close', handleClose)
    return () => dialog.removeEventListener('close', handleClose)
  }, [onClose])

  /** `2026-12-26` → 本地当天 0 点的**微秒**时间戳（和库里其他时间列一个量级）。 */
  function dueAtUs(): number | null {
    if (date === '') return null
    const [year, month, day] = date.split('-').map(Number)
    if (!year || !month || !day) return null
    return new Date(year, month - 1, day).getTime() * 1000
  }

  async function save() {
    if (busy) return
    setMessage(null)
    setBusy(true)
    try {
      await addTask(title, dueAtUs())
      // 写成功 → 让所有卡片重取一次（列表/表格/指标卡一起更新）
      useInstanceStore.getState().bumpRefresh()
      onClose()
    } catch (error) {
      setMessage(error instanceof Error ? error.message : String(error))
    } finally {
      setBusy(false)
    }
  }

  return (
    <dialog
      className="editor"
      aria-label="加一条待办"
      ref={(node) => {
        dialogRef.current = node
        if (node !== null && !node.open) node.showModal()
      }}
    >
      <div className="editor__grid">
        <p className="editor__eyebrow">加一条待办 · 写进本机 SQLite</p>

        <label className="editor__label" htmlFor="task-title">
          要做什么
        </label>
        <input
          id="task-title"
          className="editor__input"
          placeholder="写周报"
          value={title}
          autoFocus
          onChange={(event) => setTitle(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') void save()
          }}
        />

        <label className="editor__label" htmlFor="task-due">
          截止日（可空）
        </label>
        <input
          id="task-due"
          className="editor__input"
          type="date"
          value={date}
          onChange={(event) => setDate(event.target.value)}
        />

        <div className="editor__readout">
          <span className="editor__hint">
            存进去的是**整数微秒**的时间戳（不是 `2026-12-26` 这种文本）——这样排序、比较才不会出错。
          </span>
        </div>

        {message !== null && <p className="editor__problem">{message}</p>}

        <div className="editor__actions">
          <button
            className="editor__button editor__button--primary"
            type="button"
            onClick={() => void save()}
            disabled={busy || title.trim() === ''}
          >
            {busy ? '写入中…' : '加进去'}
          </button>
          <button className="editor__button" type="button" onClick={onClose}>
            取消
          </button>
        </div>
      </div>
    </dialog>
  )
}
