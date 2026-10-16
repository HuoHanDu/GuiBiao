import { useEffect, useState } from 'react'
import { FAILURE_TEXT } from '../core/workspace'
import { readAppVersion, readDatabase } from '../shell/tauri'
import type { DatabaseInfo } from '../shell/tauri'
import { StatusBar } from './StatusBar'
import type { StatusRow } from './StatusBar'
import { Workspace } from './Workspace'
import type { LayoutState } from './Workspace'
import './App.css'

/** 一个"可能还没到、可能出错"的值。 */
type Probe<T> =
  | { status: 'pending' }
  | { status: 'ok'; value: T }
  | { status: 'error'; message: string }

const HOURS = 24

/** 从路径里取文件名（状态条只放得下文件名，完整路径挂在 title 上）。 */
function fileNameOf(path: string): string {
  return path.split(/[\\/]/).pop() ?? path
}

export function App() {
  const [version, setVersion] = useState<Probe<string>>({ status: 'pending' })
  const [database, setDatabase] = useState<Probe<DatabaseInfo>>({ status: 'pending' })
  const [layout, setLayout] = useState<LayoutState>({ kind: 'pending' })
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let alive = true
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

  const layoutRow: StatusRow =
    layout.kind === 'restored'
      ? { term: '布局', status: 'ok', text: '已恢复上次' }
      : layout.kind === 'default'
        ? { term: '布局', status: 'ok', text: '出厂默认' }
        : layout.kind === 'fallback'
          ? {
              term: '布局',
              status: 'error',
              text: '回退默认',
              hint: FAILURE_TEXT[layout.reason],
            }
          : layout.kind === 'unavailable'
            ? { term: '布局', status: 'error', text: '读不到', hint: layout.message }
            : layout.kind === 'save-failed'
              ? { term: '布局', status: 'error', text: '落库失败', hint: layout.message }
              : { term: '布局', status: 'pending', text: '读取中…' }

  const rows: StatusRow[] = [
    {
      term: '通道',
      status: version.status,
      text:
        version.status === 'ok'
          ? `app_version ${version.value}`
          : version.status === 'error'
            ? version.message
            : '读取中…',
    },
    {
      term: '库',
      status: database.status,
      text:
        database.status === 'ok'
          ? fileNameOf(database.value.path)
          : database.status === 'error'
            ? database.message
            : '读取中…',
      hint: database.status === 'ok' ? database.value.path : undefined,
    },
    {
      term: '表',
      status: database.status,
      text: database.status === 'ok' ? `${database.value.tables.length} 张` : '—',
      hint: database.status === 'ok' ? database.value.tables.join(' · ') : undefined,
    },
    layoutRow,
  ]

  const now = new Date()
  const hour = now.getHours()
  const clock = `${String(hour).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`
  // 竖杆落在第 hour 个格子的正中间（24 格，每格占 1/24）
  const markAt = `${(((hour + 0.5) / HOURS) * 100).toFixed(3)}%`

  return (
    <div className="app">
      <header className="app__bar">
        <h1 className="app__wordmark">圭表</h1>
        <p className="app__tagline">以你的每一天为刻度</p>
        <span className="app__stage">布局持久化 · 第 4 步</span>
      </header>

      <main className="app__workspace">
        <Workspace onLayoutState={setLayout} />
      </main>

      <StatusBar rows={rows} clock={clock} markAt={markAt} onReload={() => setAttempt((n) => n + 1)} />
    </div>
  )
}
