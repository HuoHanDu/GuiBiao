import { useEffect, useRef } from 'react'
import { CATALOG, CARD_TYPES } from './registry'
import type { CardType } from './registry'
import './ComponentEditor.css'

/**
 * 「＋ 新建」的类型选择（M1′）。
 *
 * 目录里有什么类型，这里就列什么——**不用改这个文件**（规格 §5.3 的"编译期写死的表"）。
 * 规格里还差的那几个类型列在下面「还没做」区，明确标出来，不假装能用。
 */

/** 规格 §5.3 里计划中、还没做的类型（做了就从这里删掉，搬进 CATALOG）。 */
const PLANNED: { title: string; purpose: string }[] = []

export function NewCardChooser({
  onPick,
  onClose,
}: {
  onPick: (type: CardType) => void
  onClose: () => void
}) {
  const dialogRef = useRef<HTMLDialogElement | null>(null)

  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return
    const handleClose = () => onClose()
    dialog.addEventListener('close', handleClose)
    return () => dialog.removeEventListener('close', handleClose)
  }, [onClose])

  return (
    <dialog
      className="editor chooser"
      aria-label="新建组件"
      ref={(node) => {
        dialogRef.current = node
        if (node !== null && !node.open) node.showModal()
      }}
    >
      <div className="editor__grid chooser__grid">
        <p className="editor__eyebrow">新建组件 · 选一个类型（建好会直接打开编辑器）</p>

        {CARD_TYPES.map((type) => (
          <button
            key={type}
            className="chooser__item"
            type="button"
            onClick={() => onPick(type)}
          >
            <span className="chooser__name">{CATALOG[type].title}</span>
            <span className="chooser__purpose">{CATALOG[type].purpose}</span>
          </button>
        ))}

        {/* 规格 §5.3 的 8 个都做完之后，这里就是空的（空就不显示，别留一个空标题） */}
        {PLANNED.length > 0 && (
          <>
            <p className="chooser__section">还没做（规格 §5.3 里剩下的）</p>
            {PLANNED.map((item) => (
              <button key={item.title} className="chooser__item" type="button" disabled>
                <span className="chooser__name">{item.title}</span>
                <span className="chooser__purpose">{item.purpose}</span>
              </button>
            ))}
          </>
        )}

        <div className="editor__actions">
          <button className="editor__button" type="button" onClick={onClose}>
            取消
          </button>
        </div>
      </div>
    </dialog>
  )
}
