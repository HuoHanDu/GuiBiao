import { useEffect, useRef } from 'react'
import './ContextMenu.css'

/**
 * **自己的右键菜单**（替掉 WebView 自带的"打印/检查"那套）。
 *
 * 为什么自己做：自带菜单是浏览器的东西，出现在一个桌面工作台上很出戏，
 * 而且它提供的动作（后退、打印、重新加载页面）在这里全是噪音甚至危险。
 *
 * 做法：在工作区上拦 `contextmenu`，按"右键点到了哪一格"算出菜单项，
 * 然后用一个绝对定位的小面板画出来；点外面或按 Esc 就关。
 * 输入框/文本域里**不拦**——那里需要系统的复制粘贴菜单。
 */

export type ContextMenuItem = {
  label: string
  /** 危险动作（删除一类）用强调色 */
  tone?: 'danger'
  onSelect: () => void
}

export function ContextMenu({
  x,
  y,
  title,
  items,
  onClose,
}: {
  x: number
  y: number
  /** 菜单顶部那句"这是哪个格子"（没有就不显示） */
  title?: string
  items: ContextMenuItem[]
  onClose: () => void
}) {
  const ref = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    const handleDown = (event: MouseEvent) => {
      if (ref.current !== null && !ref.current.contains(event.target as Node)) onClose()
    }
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    // 用 capture：免得被下面的点击处理先吃掉
    document.addEventListener('mousedown', handleDown, true)
    document.addEventListener('keydown', handleKey)
    return () => {
      document.removeEventListener('mousedown', handleDown, true)
      document.removeEventListener('keydown', handleKey)
    }
  }, [onClose])

  // 贴着窗口边缘时别把菜单画到外面去
  const width = 12 * 16
  const left = Math.min(x, window.innerWidth - width - 8)
  const top = Math.min(y, window.innerHeight - (items.length * 32 + 60))

  return (
    <div
      ref={ref}
      className="ctxmenu"
      style={{ left, top }}
      role="menu"
      aria-label="卡片菜单"
    >
      {title !== undefined && <p className="ctxmenu__title">{title}</p>}
      {items.map((item) => (
        <button
          key={item.label}
          className="ctxmenu__item"
          type="button"
          data-tone={item.tone}
          role="menuitem"
          onClick={() => {
            item.onSelect()
            onClose()
          }}
        >
          {item.label}
        </button>
      ))}
    </div>
  )
}
