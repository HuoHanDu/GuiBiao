import { getCurrentWindow } from '@tauri-apps/api/window'
import { useEffect } from 'react'
import './TitleBar.css'

/**
 * **无边框窗口的缩放边框**（外壳改造）。
 *
 * 原生标题栏去掉之后，系统也不再给窗口画那圈"可以拖的边"。
 * Tauri 为此留了 `startResizeDragging(方向)`：我们在四边四角各放一条**不可见**
 * 的热区（6px 宽），按下就交给系统去拖——手感与原生窗口一致（含双击边缘最大化）。
 *
 * 为什么不做成"可见的装饰边框"：窗口边缘本来就不该有装饰，
 * 它只是一个可以拖的东西。所以这里只有光标形状是唯一的线索（nwse-resize 之类）。
 */

type Direction =
  | 'North'
  | 'South'
  | 'East'
  | 'West'
  | 'NorthEast'
  | 'NorthWest'
  | 'SouthEast'
  | 'SouthWest'

const ZONES: { direction: Direction; className: string }[] = [
  { direction: 'North', className: 'frame__edge frame__edge--n' },
  { direction: 'South', className: 'frame__edge frame__edge--s' },
  { direction: 'West', className: 'frame__edge frame__edge--w' },
  { direction: 'East', className: 'frame__edge frame__edge--e' },
  { direction: 'NorthWest', className: 'frame__corner frame__corner--nw' },
  { direction: 'NorthEast', className: 'frame__corner frame__corner--ne' },
  { direction: 'SouthWest', className: 'frame__corner frame__corner--sw' },
  { direction: 'SouthEast', className: 'frame__corner frame__corner--se' },
]

export function WindowFrame() {
  // 边缘热区在窗口外沿，滚动条会抢事件——这里只做一件事：按住就交给系统
  useEffect(() => {
    // 什么都不订阅；只是让这个组件在非 Tauri 环境（比如浏览器里跑 vitest）不炸
  }, [])

  return (
    <div className="frame" aria-hidden="true">
      {ZONES.map((zone) => (
        <div
          key={zone.direction}
          className={zone.className}
          onPointerDown={(event) => {
            if (event.button !== 0) return
            event.preventDefault()
            void getCurrentWindow().startResizeDragging(zone.direction)
          }}
        />
      ))}
    </div>
  )
}
