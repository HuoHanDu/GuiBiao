import { PanelLeftIcon } from './icons'
import './SideRail.css'

/**
 * **左栏**（窗口外壳的一部分）：动作 ＋ 导航，收起 48px / 展开 200px。
 *
 * 为什么把"新建 / 待办 / 编辑 / 提案 / 同步"也搬进来（原来在标题条上）：
 *   标题条只该放**窗口级**的东西（拖动区、最小化/最大化/关闭），
 *   凡是"对着工作台做事"的按钮都属于工作台——所以它们在左栏。
 *   这也让标题条回到"一条安静的白带"，只留一枚「圭」印。
 *
 * 收起时用**单个汉字**当图标（今/板/单/AI），不引图标库：
 * 这个应用的名字就是汉字，字形本身是它的气质。
 */

export type RailItem = {
  /** 对应的面板 id（dockview 的 panel id） */
  id: string
  /** 收起时显示的那个字 */
  glyph: string
  label: string
}

export type RailAction = {
  glyph: string
  label: string
  /** 悬停时补一句"点它会怎样" */
  hint?: string
  onSelect: () => void
  disabled?: boolean
}

export function SideRail({
  items,
  actions,
  expanded,
  activeId,
  onActivate,
  onToggle,
}: {
  items: RailItem[]
  actions: RailAction[]
  expanded: boolean
  activeId: string | null
  onActivate: (id: string) => void
  onToggle: () => void
}) {
  return (
    <aside className={`rail${expanded ? ' rail--open' : ''}`} aria-label="导航与动作">
      {/* ① 动作：对着工作台做的事 */}
      <div className="rail__group">
        {actions.map((action) => (
          <button
            key={action.label}
            className="rail__item rail__item--action"
            type="button"
            title={`${action.label}${action.hint === undefined ? '' : ` · ${action.hint}`}`}
            aria-label={action.label}
            disabled={action.disabled === true}
            onClick={action.onSelect}
          >
            <span className="rail__glyph">{action.glyph}</span>
            {expanded && <span className="rail__label">{action.label}</span>}
          </button>
        ))}
      </div>

      <span className="rail__separator" aria-hidden="true" />

      {/* ② 导航：把已有格子切到前台；格子不在了就**建一个**（见 App 的 activateOrCreate） */}
      <ul className="rail__group rail__group--nav">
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

      <span className="rail__spacer" />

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
