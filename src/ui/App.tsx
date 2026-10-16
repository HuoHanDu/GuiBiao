import { version as reactVersion, useEffect, useState } from 'react'
import { readAppVersion } from '../shell/tauri'
import './App.css'

/** 一天 24 个刻度——圭表就是"量日影的尺子"，这一屏用刻度代表"每一天"。 */
const HOURS = Array.from({ length: 24 }, (_, hourOfDay) => hourOfDay)

/** 通道的三种状态：等待 / 拿到值 / 出错。出错也要有位置（错误态是第一版的一部分）。 */
type Probe =
  | { status: 'pending' }
  | { status: 'ok'; version: string }
  | { status: 'error'; message: string }

export function App() {
  const [probe, setProbe] = useState<Probe>({ status: 'pending' })
  const [attempt, setAttempt] = useState(0)

  // useEffect：React 的"副作用"钩子——渲染之外的事情（这里是跨进程调用）放这里。
  // 第二个参数 [attempt] 是依赖数组：attempt 变了才重新执行一次。
  useEffect(() => {
    let alive = true // 组件若已卸载，别再 setState（否则 React 会警告）
    readAppVersion()
      .then((version) => {
        if (alive) setProbe({ status: 'ok', version })
      })
      .catch((error: unknown) => {
        if (alive) setProbe({ status: 'error', message: String(error) })
      })
    return () => {
      alive = false
    }
  }, [attempt])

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
        <span className="boot__stage">骨架 · 第 0 步</span>
      </header>

      <main className="boot__body">
        <h2 className="boot__eyebrow">自检读数</h2>
        <p className="boot__lead">
          这一屏要证明三件事已经连通：原生外壳、前端界面、前端与 Rust 之间的通道。
        </p>

        <dl className="readout">
          <div className="readout__row">
            <dt className="readout__term">外壳</dt>
            <dd className="readout__desc">Tauri 2 原生窗口（Windows 上是 WebView2）</dd>
          </div>
          <div className="readout__row">
            <dt className="readout__term">前端</dt>
            <dd className="readout__desc">React {reactVersion} · TypeScript · Vite</dd>
          </div>
          <div className="readout__row">
            <dt className="readout__term">通道</dt>
            <dd className="readout__desc">
              <span className="readout__dot" data-status={probe.status} aria-hidden="true" />
              {probe.status === 'pending' && '正在问 Rust 要版本号…'}
              {probe.status === 'ok' && (
                <>
                  Rust 命令 <code className="readout__code">app_version</code> 返回：
                  <code className="readout__code">{probe.version}</code>
                </>
              )}
              {probe.status === 'error' && <>调用失败：{probe.message}</>}
            </dd>
          </div>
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
