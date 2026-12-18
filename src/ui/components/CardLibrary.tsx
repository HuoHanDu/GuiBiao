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

/** 两段式删除的"武装时间"：第一下之后要等这么久才允许真的删（防连点/双击） */
const ARM_DELAY_MS = 600

export function CardLibrary({
  definitions,
  openIds,
  onOpen,
  onDelete,
  onClose,
  inline = false,
}: {
  definitions: Record<string, ComponentDefinition>
  /** 现在工作台上开着的面板 id */
  openIds: readonly string[]
  onOpen: (id: string) => void
  onDelete: (id: string) => void
  onClose: () => void
  /** 嵌在设置窗口里时用：不弹模态，就地渲染 */
  inline?: boolean
}) {
  const dialogRef = useRef<HTMLDialogElement | null>(null)
  /**
   * 刚放回工作台的卡片：**不关对话框**（一次放回好几张才方便），
   * 但要立刻把那一行标成"已放回"，否则用户不知道点没点上。
   * `openIds` 来自父组件的 api 快照，不会因为这里点了就重渲染，所以自己记一份。
   */
  const [justOpened, setJustOpened] = useState<readonly string[]>([])
  /**
   * 正在确认删除的那一行。
   *
   * **为什么要"武装时间"**：只做两段式是不够的——快速连点两下（双击）就等于
   * "点删除 + 点确认"，一秒钟能删掉一排。作者就这么把整个库删了一遍（幸好是软删除）。
   * 所以第一下之后要等 `ARM_DELAY_MS` 才允许确认；在那之前点确认只会把它取消。
   */
  const [confirmingDelete, setConfirmingDelete] = useState<{ id: string; armed: boolean } | null>(
    null,
  )
  /** 武装定时器：到点后要把按钮从「稍等…」变成「确认删除」（否则 UI 不重渲染，第二下永远算手滑） */
  const armTimer = useRef<number | null>(null)

  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return
    const handleClose = () => onClose()
    dialog.addEventListener('close', handleClose)
    return () => dialog.removeEventListener('close', handleClose)
  }, [onClose])

  useEffect(
    () => () => {
      if (armTimer.current !== null) window.clearTimeout(armTimer.current)
    },
    [],
  )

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
    const confirming = confirmingDelete?.id === definition.id
    const armed = confirming && confirmingDelete?.armed === true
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
          {isOpen ? '切换至面板' : '打开到工作台'}
        </button>
        <button
          className="editor__button"
          type="button"
          data-tone={confirming ? 'danger' : undefined}
          onClick={() => {
            if (!confirming) {
              setConfirmingDelete({ id: definition.id, armed: false })
              if (armTimer.current !== null) window.clearTimeout(armTimer.current)
              armTimer.current = window.setTimeout(() => {
                setConfirmingDelete((previous) =>
                  previous !== null && previous.id === definition.id
                    ? { id: definition.id, armed: true }
                    : previous,
                )
              }, ARM_DELAY_MS)
              return
            }
            if (!armed) {
              // 还没"武装"完就又点了一下：当成手滑，撤销这次删除意图
              setConfirmingDelete(null)
              return
            }
            setConfirmingDelete(null)
            setJustOpened((previous) => previous.filter((id) => id !== definition.id))
            onDelete(definition.id)
          }}
        >
          {confirming ? (armed ? '确认删除' : '请稍候…') : '删除'}
        </button>
      </div>
    )
  }

  const content = (
    <div className="editor__grid">
      <p className="editor__eyebrow">
        {inline ? `当前共收录 ${all.length} 张卡片` : `卡片库 · 共 ${all.length} 张卡片`}
      </p>

      {closed.length > 0 && (
        <>
          <p className="editor__label">未打开（{closed.length}）</p>
          <div className="library__list">
            {closed.map((definition) => (
              <Row key={definition.id} definition={definition} />
            ))}
          </div>
        </>
      )}

      {opened.length > 0 && (
        <>
          <p className="editor__label">已在工作台显示（{opened.length}）</p>
          <div className="library__list library__list--quiet">
            {opened.map((definition) => (
              <Row key={definition.id} definition={definition} />
            ))}
          </div>
        </>
      )}

      {all.length === 0 && (
        <p className="editor__hint library__empty">
          当前暂无卡片。可通过「新建卡片」创建，或在「变更提案」中由 AI 辅助生成。
        </p>
      )}

      <div className="editor__readout">
        <span className="editor__hint">
          关闭面板不会删除卡片定义，该卡片仍保留于卡片库并参与云端同步。如需永久移除，请点击对应条目的「删除」。
        </span>
      </div>

      {!inline && (
        <div className="editor__actions">
          <button className="editor__button" type="button" onClick={onClose}>
            关闭
          </button>
        </div>
      )}
    </div>
  )

  if (inline) {
    return (
      <div className="settings__pane library" aria-label="卡片库">
        {content}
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
      {content}
    </dialog>
  )
}
