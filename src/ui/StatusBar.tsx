import './StatusBar.css'

/** 一行读数的状态：还在问 / 拿到了 / 出错了。 */
export type Status = 'pending' | 'ok' | 'error'

export type StatusRow = {
  term: string
  status: Status
  text: string
  /** 鼠标悬停时显示的完整信息（比如数据库的完整路径） */
  hint?: string
  /** 需要"叫起来"的那一格（比如采集在失败）：整行文字用警示色 */
  tone?: 'alert'
}

/** 一天 24 个刻度：这条尺子是「圭表」的签名，也是状态条的顶线。 */
const HOURS = Array.from({ length: 24 }, (_, hourOfDay) => hourOfDay)

export function StatusBar({
  rows,
  markAt,
  onReload,
  onOpenSettings,
  onOpenShelf,
}: {
  rows: StatusRow[]
  markAt: string
  onReload: () => void
  /** 打开设置窗口（原来左栏的功能都在里面） */
  onOpenSettings: () => void
  /** 从底部弹出卡片库 */
  onOpenShelf: () => void
}) {
  return (
    <footer className="status">
      <div className="status__ruler" aria-hidden="true">
        {HOURS.map((hourOfDay) => (
          <span
            key={hourOfDay}
            className="status__tick"
            data-major={hourOfDay % 6 === 0 ? '' : undefined}
          />
        ))}
        {/* 「表」：日影的那根杆，落在当前小时那一格 */}
        <span className="status__mark" style={{ insetInlineStart: markAt }} />
      </div>

      <div className="status__rows">
        {rows.map((row) => (
          <span className="status__row" key={row.term} title={row.hint} data-tone={row.tone}>
            <span className="status__dot" data-status={row.status} aria-hidden="true" />
            <span className="status__term">{row.term}</span>
            <span className="status__value">{row.text}</span>
          </span>
        ))}
        {/* 互动项单独成组并靠右：它们和"读数"是两种东西，混排会显得随机 */}
        <span className="status__actions">
          <button className="status__reload" type="button" onClick={onOpenShelf} title="卡片库">
            卡片库
          </button>
          <button className="status__reload" type="button" onClick={onOpenSettings} title="设置">
            设置
          </button>
          <button className="status__reload" type="button" onClick={onReload} title="刷新">
            刷新
          </button>
        </span>
      </div>
    </footer>
  )
}
