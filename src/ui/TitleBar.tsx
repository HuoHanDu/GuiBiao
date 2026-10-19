import { useEffect, useState } from 'react'
import { getCurrentWindow } from '@tauri-apps/api/window'
import { PanelLeftIcon } from './icons'
import './TitleBar.css'

/**
 * **自绘标题条**（外壳改造）。
 *
 * 为什么自己做：原生标题栏（那条写着"圭表"的灰条）把整个窗口的高度吃了 32px，
 * 而且它长得跟系统里任何一个窗口一样——这个窗口想让人一眼认出是"工作台"。
 * 所以窗口设成无边框（`decorations: false`），标题条由我们画：
 *   · 左边：一枚「圭」小印（应用的标记）＋ 一排**只有图标**的动作
 *   · 中间：留白，是**拖动区**（双击＝最大化，和原生标题栏一致）
 *   · 右边：窗口的三个按钮（最小化 / 最大化 / 关闭）
 *
 * 代价必须补上：无边框窗口**没有系统给的缩放边框**，所以另有 `WindowFrame`
 * 在四周做 8 个不可见的缩放热区（调用 `startResizeDragging`）。
 */

export type TitleBarAction = {
  glyph: string
  label: string
  /** 悬停提示里补一句"点它会怎样" */
  hint?: string
  onSelect: () => void
  disabled?: boolean
}

export function TitleBar({
  actions,
  railExpanded,
  onToggleRail,
}: {
  actions: TitleBarAction[]
  railExpanded: boolean
  onToggleRail: () => void
}) {
  const [maximized, setMaximized] = useState(false)

  // 最大化状态要跟着窗口走（用户也可能用系统快捷键）
  useEffect(() => {
    const appWindow = getCurrentWindow()
    let alive = true
    const sync = () => {
      void appWindow.isMaximized().then((value) => {
        if (alive) setMaximized(value)
      })
    }
    sync()
    const unlisten = appWindow.onResized(() => sync())
    return () => {
      alive = false
      void unlisten.then((off) => off())
    }
  }, [])

  const appWindow = () => getCurrentWindow()

  return (
    <header className="titlebar" data-tauri-drag-region>
      {/* 拖动区：整条都是（除按钮），双击＝最大化 —— 和原生标题栏的手感一致 */}
      <div
        className="titlebar__drag"
        data-tauri-drag-region
        onDoubleClick={() => void appWindow().toggleMaximize()}
      />

      <div className="titlebar__left">
        <button
          className="titlebar__seal"
          type="button"
          title="圭表 · 以你的每一天为刻度"
          aria-label="圭表"
          onClick={onToggleRail}
        >
          圭
        </button>
        <button
          className="titlebar__rail"
          type="button"
          title={railExpanded ? '收起左栏' : '展开左栏'}
          aria-label={railExpanded ? '收起左栏' : '展开左栏'}
          onClick={onToggleRail}
        >
          <PanelLeftIcon open={railExpanded} size={18} />
        </button>

        <span className="titlebar__divider" aria-hidden="true" />

        <nav className="titlebar__actions" aria-label="主要动作">
          {actions.map((action) => (
            <button
              key={action.label}
              className="titlebar__action"
              type="button"
              title={`${action.label}${action.hint === undefined ? '' : ` · ${action.hint}`}`}
              aria-label={action.label}
              disabled={action.disabled === true}
              onClick={action.onSelect}
            >
              {action.glyph}
            </button>
          ))}
        </nav>
      </div>

      <div className="titlebar__right">
        <button
          className="titlebar__control"
          type="button"
          title="最小化"
          aria-label="最小化"
          onClick={() => void appWindow().minimize()}
        >
          －
        </button>
        <button
          className="titlebar__control"
          type="button"
          title={maximized ? '还原' : '最大化'}
          aria-label={maximized ? '还原' : '最大化'}
          onClick={() => void appWindow().toggleMaximize()}
        >
          {maximized ? '❐' : '□'}
        </button>
        <button
          className="titlebar__control titlebar__control--close"
          type="button"
          title="关闭"
          aria-label="关闭"
          onClick={() => void appWindow().close()}
        >
          ✕
        </button>
      </div>
    </header>
  )
}
