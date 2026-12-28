import { useEffect, useState } from 'react'
import type { CSSProperties } from 'react'
import {
  CARD_ALIGNS,
  CARD_BACKGROUND_VARS,
  CARD_FONTS,
  CARD_OPACITIES,
  CARD_ZOOMS,
} from '../../core/component'
import type { IDockviewPanelProps } from 'dockview-react'
import type { QueryRange, QuerySort } from '../../core/component'
import { resolveDefinition } from '../../data/bindings'
import type { ResolvedBinding } from '../../data/bindings'
import { setTaskDone } from '../../data/tasks'
import { definitionIdOfPanel } from '../../core/panel-instance'
import { useInstanceStore } from '../state'
import { CATALOG } from './registry'
import type { CardIntent } from './types'
import './Card.css'

/**
 * **所有卡片型组件的统一格子渲染器**。
 *
 * 它管四件事：从共享状态取自己的定义 → 让数据层去取数 → 交给目录里对应的渲染器
 * → 保存**视图状态**（目前只有表格的临时排序）。
 * 它自己既不认识 SQL，也不认识某个具体组件的长相——
 * 这就是"组件目录"的意义（规格 §5.3）：加一个类型＝往目录里加一行，不动这里。
 */
export function ComponentPane(props: IDockviewPanelProps) {
  // 面板 id 与"定义 id"是两件事（D-175）：同一份定义可以有多个面板实例。
  // 老布局没有 params.definitionId，那就按老规矩"面板 id 就是定义 id"。
  const definitionId = definitionIdOfPanel(props.api.id, props.params)
  const definition = useInstanceStore((state) => state.definitions[definitionId])
  const refreshTick = useInstanceStore((state) => state.refreshTick)

  const [values, setValues] = useState<ResolvedBinding[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  // 视图状态：点表头换的排法、日历翻到哪个月。**不进数据库**（关掉格子就没了，也不影响定义）。
  const [sort, setSort] = useState<QuerySort | null>(null)
  const [window, setWindow] = useState<QueryRange | null>(null)
  const data = definition?.data

  useEffect(() => {
    if (data === undefined) return
    let alive = true
    setError(null)

    resolveDefinition(data, { sort, window })
      .then((resolved) => {
        if (alive) setValues(resolved)
      })
      .catch((reason: unknown) => {
        // 只要 message，不要 "Error: " 那个前缀（表达式的人话错误是主角）
        if (alive) setError(reason instanceof Error ? reason.message : String(reason))
      })

    return () => {
      alive = false
    }
  }, [data, refreshTick, sort, window])

  /**
   * 点表头：正序 → 倒序 → 取消（回到定义里的默认排序）。
   * 这样"我只是想看看"不会把定义改掉，也不用给"恢复默认"另做一个按钮。
   */
  const handleSort = (column: string) => {
    setSort((previous) => {
      if (previous === null || previous.column !== column) return { column, descending: false }
      if (!previous.descending) return { column, descending: true }
      return null
    })
  }

  /**
   * 组件发来的**意图**（写操作）：
   * · 勾完成 → 直接调仓储（用户意图明确、可逆）
   * · 改 / 删 → 交给外壳弹对话框（改要填表单，删要确认）
   * 组件自己从头到尾没碰过数据库，也没调过命令。
   */
  const handleIntent = (intent: CardIntent) => {
    setError(null)

    if (intent.kind === 'set-task-done') {
      setTaskDone(intent.id, intent.done)
        .then(() => {
          useInstanceStore.getState().bumpRefresh()
        })
        .catch((reason: unknown) => {
          setError(reason instanceof Error ? reason.message : String(reason))
        })
      return
    }

    const openTaskDialog = useInstanceStore.getState().openTaskDialog
    if (intent.kind === 'edit-task') {
      openTaskDialog({ kind: 'edit', id: intent.id, title: intent.title, dueAtUs: intent.dueAtUs })
      return
    }
    if (intent.kind === 'delete-task') {
      openTaskDialog({ kind: 'delete', id: intent.id, title: intent.title })
      return
    }
  }

  if (!definition) {
    return (
      <section className="card card--quiet">
        {/* 空格子要**说下一步怎么做**，而不是只报一个 id。
            "今天/看板/清单/功能·AI" 这几个默认格子天生没有组件（它们是占位面板），
            以前这里只显示"面板 id：board"，看起来像坏了（作者就问过）。 */}
        <p className="card__note">当前面板为空。</p>
        <p className="card__source">
          可通过「新建卡片」创建组件，或从底部「卡片库」添加已有卡片。
        </p>
        <p className="card__source">
            面板 ID：{props.api.id}　定义 ID：{definitionId}
          </p>
      </section>
    )
  }

  if (error !== null) {
    return (
      <section className="card card--quiet" data-state="error">
        <p className="card__note">数据加载失败：{error}</p>
        <p className="card__source">组件 ID：{definition.id}</p>
      </section>
    )
  }

  if (values === null) {
    return (
      <section className="card card--quiet">
        <p className="card__note">数据加载中…</p>
      </section>
    )
  }

  const spec = CATALOG[definition.type as keyof typeof CATALOG]
  if (spec === undefined) {
    return (
      <section className="card card--quiet" data-state="error">
        <p className="card__note">组件目录中未注册类型「{definition.type}」。</p>
      </section>
    )
  }

  // 形状对不上时在这里拦一道，比让每个渲染器各写一遍更不容易漏
  const shape = values[0]?.shape
  if (spec.expects === 'number' && shape !== 'number') {
    const rows = values[0]?.shape === 'rows' ? `${values[0].rows.length} 行记录` : '非数值类型'
    return (
      <section className="card card--quiet" data-state="error">
        <p className="card__note">
          该组件需要标量数值，当前数据源返回{rows}。请将数据源切换为「表达式」「静态值」「记录计数」或「距目标日期天数」。
        </p>
        <p className="card__source">组件 ID：{definition.id}</p>
      </section>
    )
  }
  if (spec.expects === 'rows' && shape !== 'rows') {
    return (
      <section className="card card--quiet" data-state="error">
        <p className="card__note">
          该组件需要多行记录，当前数据源返回标量数值。请将数据源切换为「数据查询」。
        </p>
        <p className="card__source">组件 ID：{definition.id}</p>
      </section>
    )
  }

  // 外观（definition.style）：只应用白名单内的合法取值，忽略脏值/非法值
  const appearance = definition.style ?? {}
  const appearanceStyle: CSSProperties = {
    ...(typeof appearance.zoom === 'string' && (CARD_ZOOMS as readonly string[]).includes(appearance.zoom)
      ? { zoom: appearance.zoom }
      : {}),
    ...(typeof appearance.align === 'string' && (CARD_ALIGNS as readonly string[]).includes(appearance.align)
      ? { textAlign: appearance.align as CSSProperties['textAlign'] }
      : {}),
    ...(typeof appearance.font === 'string' && (CARD_FONTS as readonly string[]).includes(appearance.font)
      ? { fontFamily: `var(--gb-font-${appearance.font})` }
      : {}),
    // 背景：用语义名映射到令牌变量（这样明暗主题自动跟随）
    ...(typeof appearance.background === 'string' &&
    CARD_BACKGROUND_VARS[appearance.background] !== undefined
      ? { background: CARD_BACKGROUND_VARS[appearance.background] }
      : {}),
    // 不透明度：整张卡（含内容）
    ...(typeof appearance.opacity === 'string' &&
    (CARD_OPACITIES as readonly string[]).includes(appearance.opacity)
      ? { opacity: Number(appearance.opacity) }
      : {}),
  }

  return (
    <div className="card-appearance" style={appearanceStyle}>
      <spec.render
        definition={definition}
        refreshToken={refreshTick}
        values={values}
        sort={sort}
        onSort={handleSort}
        onIntent={handleIntent}
        onWindow={setWindow}
      />
    </div>
  )
}
