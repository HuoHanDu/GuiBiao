import { useEffect, useState } from 'react'
import { getCurrentWindow } from '@tauri-apps/api/window'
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

export function TitleBar({ onOpenSettings }: { onOpenSettings: () => void }) {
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

      {/* 标题条只放**窗口级**的东西：一枚「圭」印（点它开合左栏）＋ 窗口三键。
          凡是"对着工作台做事"的按钮都搬到左栏去了（作者要求）。 */}
      <div className="titlebar__left">
        <button
          className="titlebar__seal"
          type="button"
          title="圭表 · 以你的每一天为刻度（点一下开合左栏）"
          aria-label="圭表"
          onClick={onOpenSettings}
        >
          圭
        </button>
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
