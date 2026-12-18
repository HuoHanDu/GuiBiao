import { useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import './ComponentEditor.css'
import './SettingsPanel.css'

/**
 * **设置窗口**（D-163）：左栏列出功能，右侧就地显示那个功能的界面。
 *
 * 为什么把左栏搬进设置窗口：原来常驻的左栏占了 190px，但一天里真正点它的次数很少；
 * 界面主体应该是卡片。所以左栏收进"设置"入口，工作区全部让给卡片。
 *
 * 两类条目：
 *  · **面板**（卡片库/采集器/主题/同步）——点开右侧就地渲染（`inline` 模式，不弹模态）；
 *  · **动作**（新建卡片/加待办/编辑这张卡/提案）——点了先关设置，再走原本的流程。
 */

export type SettingsItem = {
  key: string
  /** 左侧导航分组标题（如「外观与界面」「数据与同步」「系统」「工作台操作」） */
  group?: string
  /** 简洁符号标记 */
  glyph: string
  label: string
  /** 右侧页头一句话说明 */
  hint: string
  /** 面板类：右侧就地渲染 */
  content?: ReactNode
  /** 动作类：点一下触发（通常先关掉设置） */
  onActivate?: () => void
}

export function SettingsPanel({
  items,
  initialKey,
  onClose,
}: {
  items: SettingsItem[]
  initialKey?: string
  onClose: () => void
}) {
  const dialogRef = useRef<HTMLDialogElement | null>(null)
  const hasInitial = initialKey !== undefined && items.some((item) => item.key === initialKey)
  const [activeKey, setActiveKey] = useState(hasInitial ? (initialKey as string) : (items[0]?.key ?? ''))

  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return
    const handleClose = () => onClose()
    dialog.addEventListener('close', handleClose)
    return () => dialog.removeEventListener('close', handleClose)
  }, [onClose])

  const active = items.find((item) => item.key === activeKey) ?? items[0]

  // 按 group 保序分组，让“系统配置”与“工作台操作”在视觉上有清晰边界
  const groups: { title: string | null; entries: SettingsItem[] }[] = []
  for (const item of items) {
    const title = item.group ?? null
    const last = groups[groups.length - 1]
    if (last !== undefined && last.title === title) {
      last.entries.push(item)
    } else {
      groups.push({ title, entries: [item] })
    }
  }

  function select(item: SettingsItem): void {
    if (item.content !== undefined) {
      setActiveKey(item.key)
      return
    }
    onClose()
    item.onActivate?.()
  }

  return (
    <dialog
      className="editor settings"
      aria-label="设置中心"
      ref={(node) => {
        dialogRef.current = node
        if (node !== null && !node.open) node.showModal()
      }}
    >
      <div className="settings__body">
        <nav className="settings__nav" aria-label="设置导航">
          <div className="settings__navHeader">
            <p className="settings__navTitle">设置中心</p>
          </div>
          {groups.map((group, groupIndex) => (
            <div key={group.title ?? `group-${groupIndex}`} className="settings__group">
              {group.title !== null && <p className="settings__groupTitle">{group.title}</p>}
              {group.entries.map((item) => (
                <button
                  key={item.key}
                  className="settings__item"
                  type="button"
                  data-active={item.key === active?.key ? '' : undefined}
                  onClick={() => select(item)}
                >
                  <span className="settings__glyph" aria-hidden="true">
                    {item.glyph}
                  </span>
                  <span className="settings__label">{item.label}</span>
                </button>
              ))}
            </div>
          ))}
        </nav>

        <section className="settings__stage" aria-label={active?.label ?? '设置'}>
          <header className="settings__header">
            <div className="settings__headerText">
              <h2 className="settings__title">{active?.label ?? '设置'}</h2>
              {active?.hint !== undefined && <p className="settings__subtitle">{active.hint}</p>}
            </div>
            <button
              className="settings__close"
              type="button"
              onClick={onClose}
              aria-label="关闭设置"
              title="关闭设置（Esc）"
            >
              ✕
            </button>
          </header>

          <div className="settings__content">
            {active?.content !== undefined ? (
              active.content
            ) : (
              <div className="settings__intro">
                <p className="settings__introTitle">{active?.label}</p>
                <p className="settings__introHint">{active?.hint}</p>
              </div>
            )}
          </div>
        </section>
      </div>
    </dialog>
  )
}
