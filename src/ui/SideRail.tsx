import './SideRail.css'
import { PanelLeftIcon } from './icons'

/**
 * **左栏（可伸缩的导航轨道）**（外壳改造）。
 *
 * 收起时只有 48px：一列**单个汉字**当图标（今 / 板 / 单 / AI）。
 * 为什么用汉字不用图标字体：这个应用的名字就是两个汉字（圭表），
 * 字形本身是它的一部分；而且不用引图标库、不用管图标在不同 DPI 下的糊。
 *
 * 展开时 200px，汉字旁边补上名字。点一下就把对应的格子切到前台
 * （`onActivate` → dockview 的 `setActive`），**不新建格子**——左栏是"导航"，不是"内容"。
 */

export type RailItem = {
  /** 对应的面板 id（dockview 的 panel id） */
  id: string
  /** 收起时显示的那个字 */
  glyph: string
  label: string
}

export function SideRail({
  items,
  expanded,
  activeId,
  onActivate,
  onToggle,
}: {
  items: RailItem[]
  expanded: boolean
  activeId: string | null
  onActivate: (id: string) => void
  onToggle: () => void
}) {
  return (
    <aside className={`rail${expanded ? ' rail--open' : ''}`} aria-label="导航">
      <ul className="rail__list">
        {items.map((item) => (
          <li key={item.id}>
            <button
              className="rail__item"
              type="button"
              data-active={item.id === activeId ? '' : undefined}
              title={expanded ? undefined : item.label}
              aria-label={item.label}
              onClick={() => onActivate(item.id)}
            >
              <span className="rail__glyph">{item.glyph}</span>
              {expanded && <span className="rail__label">{item.label}</span>}
            </button>
          </li>
        ))}
      </ul>

      <button
        className="rail__toggle"
        type="button"
        title={expanded ? '收起左栏' : '展开左栏'}
        aria-label={expanded ? '收起左栏' : '展开左栏'}
        onClick={onToggle}
      >
        <PanelLeftIcon open={expanded} />
      </button>
    </aside>
  )
}
