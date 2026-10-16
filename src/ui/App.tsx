import { version as reactVersion, useEffect, useState, type ReactNode } from 'react'
import { readAppVersion, readDatabase, type DatabaseInfo } from '../shell/tauri'
import './App.css'

/** 一天 24 个刻度——圭表就是"量日影的尺子"，这一屏用刻度代表"每一天"。 */
const HOURS = Array.from({ length: 24 }, (_, hourOfDay) => hourOfDay)

/** 每个读数格只有三种状态：还在问 / 拿到了 / 出错了。 */
type Status = 'pending' | 'ok' | 'error'

/** 一个"可能还没到、可能出错"的值。`<T>` 是 TypeScript 的泛型：T 换成 string 就是"字符串的取值过程"。 */
type Probe<T> =
  | { status: 'pending' }
  | { status: 'ok'; value: T }
  | { status: 'error'; message: string }

/**
 * 读数表的一行。这不是新概念，只是把重复的 JSX 收进一个函数（React 叫"组件"）。
 * `{ term, status, children }` 是它接收的三个参数（props）。
 */
function ReadoutRow({
  term,
  status,
  children,
}: {
  term: string
  status: Status
  children: ReactNode
}) {
  return (
    <div className="readout__row">
      <dt className="readout__term">{term}</dt>
      <dd className="readout__desc">
        <span className="readout__dot" data-status={status} aria-hidden="true" />
        {children}
      </dd>
    </div>
  )
}

export function App() {
  const [version, setVersion] = useState<Probe<string>>({ status: 'pending' })
  const [database, setDatabase] = useState<Probe<DatabaseInfo>>({ status: 'pending' })
  const [attempt, setAttempt] = useState(0)

  // useEffect：React 的"副作用"钩子——渲染之外的事情（这里是跨进程调用）放这里。
  // 第二个参数 [attempt] 是依赖数组：attempt 变了才重新执行一次。
  useEffect(() => {
    let alive = true // 组件若已卸载，别再 setState
    readAppVersion()
      .then((value) => {
        if (alive) setVersion({ status: 'ok', value })
      })
      .catch((error: unknown) => {
        if (alive) setVersion({ status: 'error', message: String(error) })
      })
    return () => {
      alive = false
    }
  }, [attempt])

  useEffect(() => {
    let alive = true
    readDatabase()
      .then((value) => {
        if (alive) setDatabase({ status: 'ok', value })
      })
      .catch((error: unknown) => {
        if (alive) setDatabase({ status: 'error', message: String(error) })
      })
    return () => {
      alive = false
    }
  }, [attempt])

  // 把三态翻译成给人看的一句话。用三元表达式，从"还没到"一路问到"拿到了"。
  const versionText =
    version.status === 'pending'
      ? '正在问 Rust…'
      : version.status === 'error'
        ? `调用失败：${version.message}`
        : version.value

  const databaseText =
    database.status === 'pending'
      ? '正在问 Rust…'
      : database.status === 'error'
        ? `调用失败：${database.message}`
        : database.value.path

  const tablesText =
    database.status !== 'ok'
      ? '—'
      : `${database.value.tables.length} 张：${database.value.tables.join(' · ')}`

  const now = new Date()
  const hour = now.getHours()
  const clock = `${String(hour).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`
  // 竖杆落在第 hour 个格子的正中间（24 格，每格占 1/24）
  const markAt = `${(((hour + 0.5) / HOURS.length) * 100).toFixed(3)}%`

  return (
    <div className="boot">
      <header className="boot__bar">
        <h1 className="boot__wordmark">圭表</h1>
        <p className="boot__tagline">以你的每一天为刻度</p>
        <span className="boot__stage">骨架 · 第 2 步</span>
      </header>

      <main className="boot__body">
        <h2 className="boot__eyebrow">自检读数</h2>
        <p className="boot__lead">
          这一屏要证明四件事已经连通：原生外壳、前端界面、前端与 Rust 的通道、本机数据库。
        </p>

        <dl className="readout">
          <ReadoutRow term="外壳" status="ok">
            Tauri 2 原生窗口（Windows 上是 WebView2）
          </ReadoutRow>
          <ReadoutRow term="前端" status="ok">
            React {reactVersion} · TypeScript · Vite
          </ReadoutRow>
          <ReadoutRow term="通道" status={version.status}>
            Rust 命令 <code className="readout__code">app_version</code> 返回：{versionText}
          </ReadoutRow>
          <ReadoutRow term="数据库" status={database.status}>
            <code className="readout__code readout__path">{databaseText}</code>
          </ReadoutRow>
          <ReadoutRow term="表" status={database.status}>
            {tablesText}
          </ReadoutRow>
        </dl>

        <button className="boot__action" type="button" onClick={() => setAttempt((n) => n + 1)}>
          重新读一次
        </button>
      </main>

      <footer className="ruler" aria-hidden="true">
        <span className="ruler__legend">此刻 {clock}</span>
        <div className="ruler__scale">
          {HOURS.map((hourOfDay) => (
            <span
              key={hourOfDay}
              className="ruler__tick"
              data-major={hourOfDay % 6 === 0 ? '' : undefined}
            />
          ))}
          <span className="ruler__mark" style={{ insetInlineStart: markAt }} />
        </div>
        <span className="ruler__legend">0—24 时</span>
      </footer>
    </div>
  )
}
