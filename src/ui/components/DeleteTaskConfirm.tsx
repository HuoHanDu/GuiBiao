import { useEffect, useRef, useState } from 'react'
import { removeTask } from '../../data/tasks'
import { useInstanceStore } from '../state'
import './ComponentEditor.css'

/**
 * 删一条待办的**确认框**。
 *
 * 为什么这里要确认、而"加"不要：加是**可逆的**（不想要了删掉就行），
 * 删是**不可逆的**（现在没有回收站）。凡是不可逆的操作都多问一句——
 * 这条规矩在规格 §6.2 里是对 AI 说的，对人同样成立。
 *
 * 删的是**软删除**：库里的行还在（带 `deleted_at_us`），将来做回收站/同步都有据可查。
 */
export function DeleteTaskConfirm({
  task,
  onClose,
}: {
  task: { id: string; title: string }
  onClose: () => void
}) {
  const dialogRef = useRef<HTMLDialogElement | null>(null)
  const [message, setMessage] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return
    const handleClose = () => onClose()
    dialog.addEventListener('close', handleClose)
    return () => dialog.removeEventListener('close', handleClose)
  }, [onClose])

  async function remove() {
    if (busy) return
    setMessage(null)
    setBusy(true)
    try {
      await removeTask(task.id)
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
      aria-label="删除待办"
      ref={(node) => {
        dialogRef.current = node
        if (node !== null && !node.open) node.showModal()
      }}
    >
      <div className="editor__grid">
        <p className="editor__eyebrow">删除待办</p>

        <p className="editor__label">待删除条目</p>
        <p className="editor__value">{task.title}</p>

        <div className="editor__readout">
          <span className="editor__hint">
            删除后该待办将从所有卡片中移除。记录将以软删除形式保留在本地数据库中，当前界面暂未提供恢复入口。
          </span>
        </div>

        {message !== null && <p className="editor__problem">{message}</p>}

        <div className="editor__actions">
          <button
            className="editor__button editor__button--danger"
            type="button"
            onClick={() => void remove()}
            disabled={busy}
          >
            {busy ? '删除中…' : '确认删除'}
          </button>
          <button className="editor__button" type="button" onClick={onClose}>
            取消
          </button>
        </div>
      </div>
    </dialog>
  )
}
