import { useEffect, useRef, useState } from 'react'
import type { NewPanelPlacement, PlacementKind } from '../../core/layout'
import { PLACEMENT_KINDS, PLACEMENT_LABELS, describePlacement, makePlacement } from '../../core/layout'
import { CATALOG, CARD_TYPES } from './registry'
import type { CardType } from './registry'
import './ComponentEditor.css'

/**
 * 「＋ 新建」：**选类型 ＋ 选落点**。
 *
 * 落点这件事是 §17 D-108 记下来的"用起来最烦的一件事"：以前新卡片一律堆进中间那一格，
 * 想摆开只能手动拖。现在先在这里选好（目标格子 ＋ 怎么放），一步到位。
 *
 * 目录里有什么类型，这里就列什么——**不用改这个文件**（规格 §5.3 的"编译期写死的表"）。
 */

/** 规格 §5.3 里计划中、还没做的类型（做了就从这里删掉，搬进 CATALOG）。现在空了。 */
const PLANNED: { title: string; purpose: string }[] = []

export function NewCardChooser({
  panels,
  defaultReference,
  onPick,
  onClose,
  inline = false,
}: {
  /** 现在有哪些格子（落点的候选） */
  panels: { id: string; title: string }[]
  /** 默认落在谁身上（通常是当前激活的格子） */
  defaultReference: string
  onPick: (type: CardType, placement: NewPanelPlacement) => void
  onClose: () => void
  /** 嵌在设置窗口时用：不弹模态，就地渲染 */
  inline?: boolean
}) {
  const dialogRef = useRef<HTMLDialogElement | null>(null)
  const [reference, setReference] = useState(defaultReference)
  const [kind, setKind] = useState<PlacementKind>('stack')

  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return
    const handleClose = () => onClose()
    dialog.addEventListener('close', handleClose)
    return () => dialog.removeEventListener('close', handleClose)
  }, [onClose])

  const titleOf = (id: string) => panels.find((panel) => panel.id === id)?.title ?? id
  const placement = makePlacement(kind, reference)
  // 目标格子可能已经被关掉了（面板列表是打开时抓的），兜一下底
  const referenceExists = panels.some((panel) => panel.id === reference)

  const content = (
    <div className="editor__grid chooser__grid">
      {!inline && <p className="editor__eyebrow">新建组件 · 选择类型与放置位置</p>}

      <label className="editor__label" htmlFor="chooser-target">
        目标面板
      </label>
      <select
        id="chooser-target"
        className="editor__input"
        value={referenceExists ? reference : (panels[0]?.id ?? '')}
        onChange={(event) => setReference(event.target.value)}
      >
        {panels.map((panel) => (
          <option key={panel.id} value={panel.id}>
            {panel.title}
          </option>
        ))}
      </select>

      <label className="editor__label" htmlFor="chooser-way">
        放置方式
      </label>
      <select
        id="chooser-way"
        className="editor__input"
        value={kind}
        onChange={(event) => setKind(event.target.value as PlacementKind)}
      >
        {PLACEMENT_KINDS.map((option) => (
          <option key={option} value={option}>
            {PLACEMENT_LABELS[option]}
          </option>
        ))}
      </select>

      <div className="editor__readout">
        <span className="editor__hint">{describePlacement(placement, titleOf)}</span>
      </div>

      {CARD_TYPES.map((type) => (
        <button
          key={type}
          className="chooser__item"
          type="button"
          onClick={() => onPick(type, placement)}
        >
          <span className="chooser__name">{CATALOG[type].title}</span>
          <span className="chooser__purpose">{CATALOG[type].purpose}</span>
        </button>
      ))}

      {/* 规格 §5.3 的 8 个都做完之后，这里就是空的（空就不显示，别留一个空标题） */}
      {PLANNED.length > 0 && (
        <>
          <p className="chooser__section">规划中的组件类型</p>
          {PLANNED.map((item) => (
            <button key={item.title} className="chooser__item" type="button" disabled>
              <span className="chooser__name">{item.title}</span>
              <span className="chooser__purpose">{item.purpose}</span>
            </button>
          ))}
        </>
      )}

      {!inline && (
        <div className="editor__actions">
          <button className="editor__button" type="button" onClick={onClose}>
            取消
          </button>
        </div>
      )}
    </div>
  )

  if (inline) {
    return (
      <div className="settings__pane chooser" aria-label="新建组件">
        {content}
      </div>
    )
  }

  return (
    <dialog
      className="editor chooser"
      aria-label="新建组件"
      ref={(node) => {
        dialogRef.current = node
        if (node !== null && !node.open) node.showModal()
      }}
    >
      {content}
    </dialog>
  )
}
