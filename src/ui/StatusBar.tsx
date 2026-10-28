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

/**
 * 状态条。
 *
 * 这里原本有一把 24 格刻度尺（「圭表」的签名：一天 24 格 + 一根标记当前小时的竖杆）。
 * 但那根杆依赖"此刻几点"这个读数，而「此刻」已经被删掉了 —— 一把没有指针的尺子只剩装饰，
 * 作者也问"为什么会有刻度"。所以去掉了，顶部改回一条普通的发丝线。
 * 如果以后把"当前时刻"作为可选的格子加回来，尺子可以跟着回来（历史见 D-173）。
 */
export function StatusBar({
  rows,
  onReload,
  onOpenSettings,
  onOpenShelf,
}: {
  rows: StatusRow[]
  onReload: () => void
  /** 打开设置窗口（原来左栏的功能都在里面） */
  onOpenSettings: () => void
  /** 从底部弹出卡片库 */
  onOpenShelf: () => void
}) {
  return (
    <footer className="status">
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
