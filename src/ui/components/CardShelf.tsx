import { useEffect, useRef } from 'react'
import type { ComponentDefinition } from '../../core/component'
import { CATALOG } from './registry'
import type { CardType } from './registry'
import './CardShelf.css'

/**
 * **卡片库（底部上弹的那种）**（D-164）。
 *
 * 作者要的交互：状态条上的「卡片库」点一下，**从下面弹出一个小的列表**，
 * 而不是中间那种大对话框。列表里的卡片可以：
 *   · **点一下** → 放到工作台；
 *   · **拖进工作区** → 落到你松手的那个格子里（HTML5 drag，dataTransfer 里只放卡片 id）。
 *
 * 为什么不做成对话框：卡片库是"取东西"的地方，取完就该消失；
 * 大对话框会挡住工作台，而拖拽必须看得见工作台。
 */

export const CARD_DRAG_TYPE = 'application/x-guibiao-card'

export function CardShelf({
  definitions,
  openIds,
  onPlace,
  onClose,
}: {
  definitions: Record<string, ComponentDefinition>
  /** 已经在工作台上的卡片（列表里标一下，避免重复放） */
  openIds: readonly string[]
  onPlace: (id: string) => void
  onClose: () => void
}) {
  const rootRef = useRef<HTMLDivElement | null>(null)
  const cards = Object.values(definitions).sort((left, right) =>
    String(left.title ?? left.id).localeCompare(String(right.title ?? right.id), 'zh-Hans-CN'),
  )

  // 点外面 / 按 Esc 关掉（popover 的基本礼貌）
  useEffect(() => {
    const handlePointer = (event: MouseEvent) => {
      if (rootRef.current !== null && !rootRef.current.contains(event.target as Node)) onClose()
    }
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('mousedown', handlePointer)
    window.addEventListener('keydown', handleKey)
    return () => {
      window.removeEventListener('mousedown', handlePointer)
      window.removeEventListener('keydown', handleKey)
    }
  }, [onClose])

  return (
    <div className="shelf" ref={rootRef} role="dialog" aria-label="卡片库">
      <p className="shelf__title">
        卡片库 <span className="shelf__hint">拖进工作台，或点一下放进去</span>
      </p>
      <div className="shelf__list">
        {cards.length === 0 && <p className="shelf__empty">库里还没有卡片。</p>}
        {cards.map((definition) => {
          const open = openIds.includes(definition.id)
          const typeLabel = CATALOG[definition.type as CardType]?.title ?? definition.type
          return (
            <div
              key={definition.id}
              className="shelf__row"
              data-open={open ? '' : undefined}
              draggable
              onDragStart={(event) => {
                event.dataTransfer.setData(CARD_DRAG_TYPE, definition.id)
                event.dataTransfer.setData('text/plain', definition.id)
                event.dataTransfer.effectAllowed = 'copy'
              }}
              onClick={() => {
                onPlace(definition.id)
                onClose()
              }}
              title={open ? `${typeLabel} · 已经在工作台上` : `${typeLabel} · 点击放到工作台`}
            >
              <span className="shelf__glyph" aria-hidden="true">
                {open ? '•' : '◇'}
              </span>
              <span className="shelf__name">{definition.title ?? definition.id}</span>
              <span className="shelf__type">{typeLabel}</span>
            </div>
          )
        })}
      </div>
    </div>
  )
}
