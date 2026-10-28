import { STATUS_TERMS, STATUS_TERM_LABELS } from '../../core/status-terms'
import './StatusBarSettings.css'

/**
 * 设置窗口里的「状态栏」：勾选显示 / 调整顺序。
 *
 * 配置就是"要显示的 term，按此顺序"：
 *  · 勾上 → 追加到末尾；
 *  · 取消 → 从数组里移除（＝隐藏）；
 *  · ↑ / ↓ → 在自己和邻居之间交换。
 */
export function StatusBarSettings({
  terms,
  onChange,
}: {
  /** 当前配置：要显示的 term，按显示顺序 */
  terms: readonly string[]
  onChange: (next: string[]) => void
}) {
  const hidden = STATUS_TERMS.filter((term) => !terms.includes(term))

  function move(term: string, delta: number): void {
    const index = terms.indexOf(term)
    const target = index + delta
    if (index < 0 || target < 0 || target >= terms.length) return
    const next = [...terms]
    const [item] = next.splice(index, 1)
    next.splice(target, 0, item)
    onChange(next)
  }

  return (
    <div className="statusbarSettings">
      <p className="statusbarSettings__hint">
        勾选要显示在底部状态条上的格子；顺序就是显示顺序。不勾的会被隐藏（不影响数据）。
      </p>

      <div className="statusbarSettings__list">
        {terms.map((term, index) => (
          <div className="statusbarSettings__row" key={term}>
            <label className="statusbarSettings__label">
              <input
                type="checkbox"
                checked
                onChange={() => onChange(terms.filter((item) => item !== term))}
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
                disabled={index === terms.length - 1}
                onClick={() => move(term, 1)}
                title="下移"
              >
                ↓
              </button>
            </span>
          </div>
        ))}

        {hidden.length > 0 && (
          <p className="statusbarSettings__groupTitle">已隐藏</p>
        )}
        {hidden.map((term) => (
          <div className="statusbarSettings__row" key={term}>
            <label className="statusbarSettings__label">
              <input type="checkbox" checked={false} onChange={() => onChange([...terms, term])} />
              <span className="statusbarSettings__hidden">{STATUS_TERM_LABELS[term] ?? term}</span>
            </label>
          </div>
        ))}
      </div>
    </div>
  )
}
