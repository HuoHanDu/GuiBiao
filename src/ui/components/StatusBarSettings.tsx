import { useState } from 'react'
import { STATUS_TERMS, STATUS_TERM_DEV_ONLY, STATUS_TERM_LABELS } from '../../core/status-terms'
import { probeTaskbar } from '../../shell/tauri'
import type { TaskbarItem } from '../../shell/tauri'
import './StatusBarSettings.css'

/**
 * 状态栏内置项配置：管理显示状态、排列顺序及开发者诊断模式。
 */
export function StatusBarSettings({
  terms,
  devMode,
  onChange,
  onToggleDevMode,
}: {
  terms: readonly string[]
  devMode: boolean
  onChange: (next: string[]) => void
  onToggleDevMode: (next: boolean) => void
}) {
  const selectable: readonly string[] = STATUS_TERMS.filter(
    (term) => devMode || !STATUS_TERM_DEV_ONLY.has(term),
  )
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
      <section className="settings__card">
        <div className="statusbarSettings__head">
          <div>
            <p className="settings__cardTitle">内置状态项</p>
            <p className="settings__cardDesc">
              勾选需要在底部状态栏展示的运行状态项，并调整从左至右的排列顺序；隐藏项不影响后台数据更新。
            </p>
          </div>
          <label className="statusbarSettings__devToggle">
            <input
              type="checkbox"
              checked={devMode}
              onChange={(event) => onToggleDevMode(event.target.checked)}
            />
            <span>开发者诊断模式</span>
          </label>
        </div>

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
                  aria-label={`上移 ${STATUS_TERM_LABELS[term] ?? term}`}
                >
                  ↑
                </button>
                <button
                  type="button"
                  className="statusbarSettings__button"
                  disabled={index === shown.length - 1}
                  onClick={() => move(term, 1)}
                  title="下移"
                  aria-label={`下移 ${STATUS_TERM_LABELS[term] ?? term}`}
                >
                  ↓
                </button>
              </span>
            </div>
          ))}

          {hidden.length > 0 && <p className="statusbarSettings__groupTitle">已隐藏项</p>}
          {hidden.map((term) => (
            <div className="statusbarSettings__row" key={term}>
              <label className="statusbarSettings__label">
                <input
                  type="checkbox"
                  checked={false}
                  onChange={() => onChange([...shown, term])}
                />
                <span className="statusbarSettings__hidden">
                  {STATUS_TERM_LABELS[term] ?? term}
                </span>
              </label>
            </div>
          ))}

          {!devMode && hiddenDevCount > 0 && (
            <p className="settings__cardDesc">
              另有 {hiddenDevCount} 项底层诊断指标（通道、数据库、布局、组件、采集状态等），开启「开发者诊断模式」后可按需勾选。
            </p>
          )}
        </div>
      </section>

      {devMode && (
        <section className="settings__card">
          <p className="settings__cardTitle">任务栏状态检测（开发诊断 · 只读）</p>
          <p className="settings__cardDesc">
            按需读取 Windows 任务栏的 UI Automation 公开属性（名称、ItemStatus、HelpText 与进程名）用于消息提醒能力评估，不读取任何聊天内容，也不会修改系统状态。
          </p>
          <div className="statusbarSettings__probeActions">
            <button
              className="editor__button"
              type="button"
              disabled={probing}
              onClick={() => void runProbe()}
            >
              {probing ? '检测中…' : '执行任务栏检测'}
            </button>
            {probeError !== '' && (
              <span className="statusbarSettings__probeError">{probeError}</span>
            )}
          </div>
          {probeRows.length > 0 && (
            <div className="statusbarSettings__probeTable">
              <div className="statusbarSettings__probeHead">
                <span>窗口名称</span>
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
