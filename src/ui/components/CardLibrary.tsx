import { useEffect, useRef, useState } from 'react'
import type { ComponentDefinition } from '../../core/component'
import { CATALOG } from './registry'
import type { CardType } from './registry'
import './ComponentEditor.css'
import './CardLibrary.css'

/**
 * **卡片库**（补上一个真实的窟窿）。
 *
 * 为什么要有它：关掉一个格子的标签页**只是关掉了那个"格子"**，
 * 卡片定义一直躺在库里（有时序同步着）。但界面上原来没有任何地方能把它找回来——
 * 用户看到的现象就是"我的卡片不见了"。
 *
 * 这里把库里**所有**卡片列出来，标明哪些正开着；关掉的点一下就回到工作台。
 */

export function CardLibrary({
  definitions,
  openIds,
  onOpen,
  onDelete,
  onClose,
}: {
  definitions: Record<string, ComponentDefinition>
  /** 现在工作台上开着的面板 id */
  openIds: readonly string[]
  onOpen: (id: string) => void
  onDelete: (id: string) => void
  onClose: () => void
}) {
  const dialogRef = useRef<HTMLDialogElement | null>(null)
  /**
   * 刚放回工作台的卡片：**不关对话框**（一次放回好几张才方便），
   * 但要立刻把那一行标成"已放回"，否则用户不知道点没点上。
   * `openIds` 来自父组件的 api 快照，不会因为这里点了就重渲染，所以自己记一份。
   */
  const [justOpened, setJustOpened] = useState<readonly string[]>([])
  /** 正在确认删除的那一行（两段式：先点「删除」，再点「确认删除」） */
  const [confirmingDelete, setConfirmingDelete] = useState<string | null>(null)

  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return
    const handleClose = () => onClose()
    dialog.addEventListener('close', handleClose)
    return () => dialog.removeEventListener('close', handleClose)
  }, [onClose])

  const open = new Set([...openIds, ...justOpened])
  const all = Object.values(definitions).sort((left, right) =>
    (left.title ?? left.id).localeCompare(right.title ?? right.id, 'zh-Hans-CN'),
  )
  const closed = all.filter((definition) => !open.has(definition.id))
  const opened = all.filter((definition) => open.has(definition.id))

  const describeKind = (definition: ComponentDefinition): string =>
    CATALOG[definition.type as CardType]?.title ?? definition.type

  const Row = ({ definition }: { definition: ComponentDefinition }) => {
    const isOpen = open.has(definition.id)
    const confirming = confirmingDelete === definition.id
    return (
      <div className="library__row">
        <span className="library__title">{definition.title ?? definition.id}</span>
        <span className="library__kind">{describeKind(definition)}</span>
        <button
          className="editor__button"
          type="button"
          onClick={() => {
            onOpen(definition.id)
            // **不关窗**：一次放回好几张时才不折腾
            setJustOpened((previous) =>
              previous.includes(definition.id) ? previous : [...previous, definition.id],
            )
          }}
        >
          {isOpen ? '切过去' : '放到工作台'}
        </button>
        <button
          className="editor__button"
          type="button"
          data-tone={confirming ? 'danger' : undefined}
          onClick={() => {
            if (!confirming) {
              setConfirmingDelete(definition.id)
              return
            }
            // 两段式确认：删除是不可逆的（软删除，但界面上就找不回来了）
            setConfirmingDelete(null)
            setJustOpened((previous) => previous.filter((id) => id !== definition.id))
            onDelete(definition.id)
          }}
        >
          {confirming ? '确认删除' : '删除'}
        </button>
      </div>
    )
  }

  return (
    <dialog
      className="editor library"
      aria-label="卡片库"
      ref={(node) => {
        dialogRef.current = node
        if (node !== null && !node.open) node.showModal()
      }}
    >
      <div className="editor__grid">
        <p className="editor__eyebrow">卡片库 · 库里一共 {all.length} 张卡片</p>

        {closed.length > 0 && (
          <>
            <p className="editor__label">没在工作台上的（{closed.length}）</p>
            <div className="library__list">
              {closed.map((definition) => (
                <Row key={definition.id} definition={definition} />
              ))}
            </div>
          </>
        )}

        {opened.length > 0 && (
          <>
            <p className="editor__label">正开着（{opened.length}）</p>
            <div className="library__list library__list--quiet">
              {opened.map((definition) => (
                <Row key={definition.id} definition={definition} />
              ))}
            </div>
          </>
        )}

        {all.length === 0 && (
          <p className="editor__hint library__empty">
            库里还没有卡片。用左栏的「＋ 新建卡片」做一个，或者用「✦ 提案」让 AI 写一张。
          </p>
        )}

        <div className="editor__readout">
          <span className="editor__hint">
            关掉格子**不会**删掉卡片：定义还在库里，也跟着同步走。想清掉一张卡，用它自己的「✕ 删除」。
          </span>
        </div>

        <div className="editor__actions">
          <button className="editor__button" type="button" onClick={onClose}>
            关闭
          </button>
        </div>
      </div>
    </dialog>
  )
}
