import { useState } from 'react'
import { STATUS_TERMS, STATUS_TERM_DEV_ONLY, STATUS_TERM_LABELS } from '../../core/status-terms'
import { probeTaskbar } from '../../shell/tauri'
import type { TaskbarItem } from '../../shell/tauri'
import './StatusBarSettings.css'

/**
 * 设置窗口里的「状态栏」：勾选显示 / 调整顺序 / 开发者模式。
 *
 * 作者的要求（D-168）：状态条默认只留"用户该看的"（同步），
 * 通道 / 库 / 表 / 布局 / 组件 / 采集 这些**实现细节**收进"开发者模式"，
 * 打开后才允许勾选。
 *
 * 配置本身仍是一个有序数组：数组里有谁就显示谁、顺序就是顺序。
 * 开发者模式只是一个"过滤器"——它决定哪些格子**允许**出现在数组里，不改配置本身。
 */
export function StatusBarSettings({
  terms,
  devMode,
  onChange,
  onToggleDevMode,
}: {
  /** 当前配置：要显示的 term，按显示顺序 */
  terms: readonly string[]
  /** 开发者模式开着没有 */
  devMode: boolean
  onChange: (next: string[]) => void
  onToggleDevMode: (next: boolean) => void
}) {
  // 可选的格子：开发者信息只在开发者模式下出现
  const selectable: readonly string[] = STATUS_TERMS.filter((term) => devMode || !STATUS_TERM_DEV_ONLY.has(term))
  const shown = terms.filter((term) => selectable.includes(term))
  const hidden = selectable.filter((term) => !shown.includes(term))
  const hiddenDevCount = STATUS_TERMS.filter(
    (term) => STATUS_TERM_DEV_ONLY.has(term) && !devMode,
  ).length

  function move(term: string, delta: number): void {
    const index = shown.indexOf(term)
    const target = index + delta
    if (index < 0 || target < 0 || target >= shown.length) return
    const next = [...shown]
    const [item] = next.splice(index, 1)
    next.splice(target, 0, item)
    onChange(next)
  }

  /** 消息检测探针：只读，点一下才跑（不轮询）。 */
  const [probeRows, setProbeRows] = useState<TaskbarItem[]>([])
  const [probeError, setProbeError] = useState('')
  const [probing, setProbing] = useState(false)

  async function runProbe(): Promise<void> {
    setProbing(true)
    setProbeError('')
    try {
      setProbeRows(await probeTaskbar())
    } catch (error) {
      setProbeError(error instanceof Error ? error.message : String(error))
    } finally {
      setProbing(false)
    }
  }

  return (
    <div className="statusbarSettings">
      <label className="statusbarSettings__devToggle">
        <input
          type="checkbox"
          checked={devMode}
          onChange={(event) => onToggleDevMode(event.target.checked)}
        />
        <span>
          开发者模式
          <span className="statusbarSettings__devHint">
            {devMode
              ? '（可显示 通道／库／表／布局／组件／采集）'
              : '（这些是排查问题用的，平时不必看）'}
          </span>
        </span>
      </label>

      <p className="statusbarSettings__hint">
        勾选要显示在底部状态条上的格子；顺序就是显示顺序。不勾的会被隐藏（不影响数据）。
      </p>

      <div className="statusbarSettings__list">
        {shown.map((term, index) => (
          <div className="statusbarSettings__row" key={term}>
            <label className="statusbarSettings__label">
              <input
                type="checkbox"
                checked
                onChange={() => onChange(shown.filter((item) => item !== term))}
              />
              <span>{STATUS_TERM_LABELS[term] ?? term}</span>
            </label>
            <span className="statusbarSettings__actions">
              <button
                type="button"
                className="statusbarSettings__button"
                disabled={index === 0}
                onClick={() => move(term, -1)}
                title="上移"
              >
                ↑
              </button>
              <button
                type="button"
                className="statusbarSettings__button"
                disabled={index === shown.length - 1}
                onClick={() => move(term, 1)}
                title="下移"
              >
                ↓
              </button>
            </span>
          </div>
        ))}

        {hidden.length > 0 && <p className="statusbarSettings__groupTitle">已隐藏</p>}
        {hidden.map((term) => (
          <div className="statusbarSettings__row" key={term}>
            <label className="statusbarSettings__label">
              <input type="checkbox" checked={false} onChange={() => onChange([...shown, term])} />
              <span className="statusbarSettings__hidden">{STATUS_TERM_LABELS[term] ?? term}</span>
            </label>
          </div>
        ))}

        {!devMode && hiddenDevCount > 0 && (
          <p className="statusbarSettings__groupTitle">
            {hiddenDevCount} 项开发者信息，开启开发者模式后才能选
          </p>
        )}
      </div>

      {devMode && (
        <section className="statusbarSettings__probe">
          <p className="statusbarSettings__groupTitle">消息检测探针（开发期，只读）</p>
          <p className="statusbarSettings__hint">
            把任务栏按钮的名字 / ItemStatus / HelpText / 进程名列出来。有新消息时跑一次，对比哪个字段变了，
            再决定要不要真做未读检测。不会读聊天正文，也不改任何东西。
          </p>
          <div className="statusbarSettings__probeActions">
            <button
              className="statusbarSettings__button"
              type="button"
              disabled={probing}
              onClick={() => void runProbe()}
            >
              {probing ? '读取中…' : '跑一次探针'}
            </button>
            {probeError !== '' && (
              <span className="statusbarSettings__probeError">{probeError}</span>
            )}
          </div>
          {probeRows.length > 0 && (
            <div className="statusbarSettings__probeTable">
              <div className="statusbarSettings__probeHead">
                <span>名称</span>
                <span>ItemStatus</span>
                <span>HelpText</span>
                <span>进程</span>
              </div>
              {probeRows.map((row, index) => (
                <div className="statusbarSettings__probeRow" key={`${row.hwnd}-${index}`}>
                  <span title={row.name}>{row.name}</span>
                  <span>{row.itemStatus === '' ? '—' : row.itemStatus}</span>
                  <span>{row.helpText === '' ? '—' : row.helpText}</span>
                  <span>{row.processName === '' ? '—' : row.processName}</span>
                </div>
              ))}
            </div>
          )}
        </section>
      )}
    </div>
  )
}
