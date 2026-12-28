/**
 * 工作区布局的**校验与序列化**（第 4 步）。
 *
 * 纯 TypeScript：不 import React / Tauri / SQLite / dockview（可单测，也能在没有窗口时跑）。
 * 规格 §4.1 的纪律：**"读不懂就回退默认布局"**——布局是偏好不是数据，
 * 坏了绝不能让应用打不开。所以校验失败**不抛异常**，而是返回一句原因，由调用方回退。
 */

/** 存储格式版本。版本对不上＝读不懂＝回退默认。 */
export const WORKSPACE_VERSION = 1

/** 存进数据库的一整份布局快照。 */
export type StoredWorkspace = {
  version: number
  /** dockview 的序列化结果（格子树 ＋ 比例）。我们只做外壳级校验，不重造它的树 */
  layout: SerializedLayout
  savedAtUs: number
}

/** dockview 序列化出来的格子树节点（只声明我们真要读的字段）。 */
export type SerializedGridNode = {
  type: 'leaf' | 'branch'
  data: unknown
  size?: number
  visible?: boolean
}

/** 一个面板的存档状态（dockview 的 GroupviewPanelState 子集）。 */
export type SerializedPanel = {
  id?: string
  contentComponent?: string
  title?: string
  params?: unknown
}

/** dockview 的 SerializedDockview（子集＋允许它带其它字段一起往返）。 */
export type SerializedLayout = {
  grid: {
    root: SerializedGridNode
    width?: number
    height?: number
    orientation?: string
  }
  panels: Record<string, SerializedPanel>
  [extra: string]: unknown
}

/** 读不懂的每一种情况。 */
export type ParseFailure =
  | 'empty'
  | 'not-json'
  | 'not-object'
  | 'unknown-version'
  | 'bad-layout-shape'
  | 'missing-panel'
  | 'duplicate-panel'
  | 'unknown-component'

/** 每种失败都有**一句人话**，状态条上直接显示这句。 */
export const FAILURE_TEXT: Record<ParseFailure, string> = {
  empty: '本地数据库中尚无已保存布局',
  'not-json': '布局数据不是有效的 JSON 格式',
  'not-object': '布局数据根节点须为对象',
  'unknown-version': '不支持的布局格式版本',
  'bad-layout-shape': '布局数据结构不符合规范',
  'missing-panel': '布局引用了不存在的面板',
  'duplicate-panel': '布局中存在重复的面板 ID',
  'unknown-component': '布局引用了未注册的组件类型',
}

export type ParseResult =
  | { ok: true; workspace: StoredWorkspace }
  | { ok: false; reason: ParseFailure }

/**
 * 从格子树里按顺序收集所有面板 id。
 * 叶子节点（一个格子）的 `data.views` 就是它里面堆叠的标签页。
 */
export function collectPanelIds(root: unknown, into: string[] = []): string[] {
  if (typeof root !== 'object' || root === null) return into
  const node = root as SerializedGridNode

  if (node.type === 'leaf') {
    const views = (node.data as { views?: unknown } | null)?.views
    if (Array.isArray(views)) {
      for (const view of views) {
        if (typeof view === 'string') into.push(view)
      }
    }
    return into
  }

  if (Array.isArray(node.data)) {
    for (const child of node.data) collectPanelIds(child, into)
  }
  return into
}

/**
 * 校验并解析一份布局快照。
 * 失败返回 `{ ok: false, reason }`，**不抛异常**——调用方据此回退默认布局。
 */
export function parseWorkspace(
  raw: string | null | undefined,
  knownComponents: readonly string[],
): ParseResult {
  if (raw === null || raw === undefined || raw.trim() === '') {
    return { ok: false, reason: 'empty' }
  }

  let value: unknown
  try {
    value = JSON.parse(raw)
  } catch {
    return { ok: false, reason: 'not-json' }
  }

  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return { ok: false, reason: 'not-object' }
  }

  const candidate = value as { version?: unknown; layout?: unknown; savedAtUs?: unknown }
  if (candidate.version !== WORKSPACE_VERSION) {
    return { ok: false, reason: 'unknown-version' }
  }

  const layout = candidate.layout as SerializedLayout | undefined
  if (
    typeof layout !== 'object' ||
    layout === null ||
    typeof layout.grid !== 'object' ||
    layout.grid === null ||
    typeof layout.grid.root !== 'object' ||
    layout.grid.root === null ||
    typeof layout.panels !== 'object' ||
    layout.panels === null ||
    Array.isArray(layout.panels)
  ) {
    return { ok: false, reason: 'bad-layout-shape' }
  }

  const seen = new Set<string>()
  for (const id of collectPanelIds(layout.grid.root)) {
    if (seen.has(id)) return { ok: false, reason: 'duplicate-panel' }
    seen.add(id)

    const panel = layout.panels[id]
    if (panel === undefined) return { ok: false, reason: 'missing-panel' }

    const component = panel.contentComponent
    if (typeof component !== 'string' || !knownComponents.includes(component)) {
      return { ok: false, reason: 'unknown-component' }
    }
  }

  return {
    ok: true,
    workspace: {
      version: WORKSPACE_VERSION,
      layout,
      savedAtUs: typeof candidate.savedAtUs === 'number' ? candidate.savedAtUs : 0,
    },
  }
}

/** 把要写库的内容打包成一行文本。 */
export function serializeWorkspace(layout: unknown, savedAtUs: number): string {
  const snapshot: StoredWorkspace = {
    version: WORKSPACE_VERSION,
    layout: layout as SerializedLayout,
    savedAtUs,
  }
  return JSON.stringify(snapshot)
}

/**
 * 布局的**内容指纹**（不含 `savedAtUs`）。
 *
 * 为什么要它：落库的信封里带着保存时间，所以**两次序列化永远不相等**；
 * 拿整段文本比"有没有变"是比不出来的。而挂载、窗口尺寸变化都会让 dockview 重新算一遍布局，
 * 如果不加这道判断，每次启动都会当成"用户改了布局"→ 写库 → 标脏 → **白白上传一整库**
 * （实测：每次启动都传 11992 字节）。
 *
 * 指纹只看 `version` 和 `layout` 两样——那才是"内容"；`savedAtUs` 是元数据。
 */
export function workspaceFingerprint(layout: unknown, version = WORKSPACE_VERSION): string {
  return JSON.stringify({ version, layout })
}
