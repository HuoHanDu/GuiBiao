import type { SystemMetrics } from '../core/custom-status'
import { invoke } from '@tauri-apps/api/core'

/**
 * **会话令牌**（D-124 的残余风险硬化，做法见 D-125）。
 *
 * 背景：wry 在 Windows 上无法把 Tauri 的初始化脚本限制在主框架
 * （它的文档原话："scripts are always added to subframes regardless of the
 * `for_main_frame_only` option"），所以沙箱里仍能看见 IPC 入口。
 * 今天它调不通（CSP 挡死），但我们要的是**保证**而不是"碰巧"。
 *
 * 做法：**每次主框架页面加载完成**时，Rust 换一个新令牌并 `eval` 进主框架的
 * `window.__GB_TOKEN__`。这里只是把它读到模块变量里，之后每条命令都带上；
 * Rust 侧逐个校验。沙箱是跨源的，读不到主页面的 window；它也不参与换届。
 */

type TokenWindow = { __GB_TOKEN__?: string }

let sessionToken: string | null = null
let waiting: Promise<string> | null = null

/** 读一次窗口上的令牌（Rust 在页面加载完成时写入）。 */
function readInjectedToken(): string | null {
  const token = (window as unknown as TokenWindow).__GB_TOKEN__
  return typeof token === 'string' && token !== '' ? token : null
}

/**
 * 等令牌出现（页面刚加载时 Rust 可能还没 `eval` 完，所以给 3 秒窗口轮询）。
 *
 * 为什么不做成"命令去领"：那就要区分"主页面"和"沙箱"——而这正是令牌要解决的问题，
 * 不能用来解决它自己。注入是单向的：只有 Rust 能写主框架的 window。
 */
function waitForToken(): Promise<string> {
  if (sessionToken !== null) return Promise.resolve(sessionToken)
  waiting ??= new Promise<string>((resolve, reject) => {
    const deadline = Date.now() + 3000
    const tick = () => {
      const found = readInjectedToken()
      if (found !== null) {
        sessionToken = found
        resolve(found)
        return
      }
      if (Date.now() > deadline) {
        waiting = null
        reject(
          new Error(
            '没等到会话令牌（窗口上没有 __GB_TOKEN__）。命令一律拒绝——这不是网络问题，是外壳没完成握手。',
          ),
        )
        return
      }
      setTimeout(tick, 40)
    }
    tick()
  })
  return waiting
}
/**
 * 通知内核：第一帧已经画好，可以把主窗口显示出来了。
 *
 * 主窗口在 `tauri.conf.json` 里是 `visible: false` —— 不这么做的话，窗口会先以
 * 系统底色/透明背板出现，实机上是一圈芥末黄，过一会才"踩实"成暗色。
 * Rust 侧有 4 秒兜底，所以这里失败也不会让窗口永远不出现。
 */
export async function windowReady(): Promise<void> {
  await invokeAuthed('window_ready')
}

/** 带令牌的 invoke：所有命令都走这里，`src/shell` 之外没人需要知道令牌的存在。 */
async function invokeAuthed<T>(command: string, args?: Record<string, unknown>): Promise<T> {
  const token = sessionToken ?? (await waitForToken())
  try {
    return await invoke<T>(command, { ...(args ?? {}), token })
  } catch (error) {
    // 页面重载后 Rust 会换新令牌；这里再读一次，若确实变了就重试一次。
    // （不无限重试：令牌错就是错，重试成瘾只会掩盖真问题）
    const fresh = readInjectedToken()
    if (fresh !== null && fresh !== token) {
      sessionToken = fresh
      return invoke<T>(command, { ...(args ?? {}), token: fresh })
    }
    throw error
  }
}

/**
 * shell 层：Tauri 命令的**唯一**调用点（`invoke` 只允许出现在这一层）。
 *
 * 为什么不干脆让 src/ui 自己 invoke：
 *   `invoke` 只认"命令名字符串"，Rust 侧改了命令名，TypeScript 编译器不会替你发现；
 *   把字符串关在这一个文件里，坏点就只剩一处。
 *
 * `invokeAuthed<string>` 里的 `<string>` 是**我们声明**的返回类型，不是 Rust 送过来的信息——
 * 类型对不上时不会报错，只会拿到意料之外的值（第 2 步做 SQLite 时会用 schema 收敛它）。
 */
export function readAppVersion(): Promise<string> {
  return invokeAuthed<string>('app_version')
}

/** 数据库文件路径 ＋ 库里有哪些表（Rust 侧 `db_path` / `list_tables` 两个命令）。 */
export type DatabaseInfo = {
  path: string
  tables: string[]
}

/**
 * 两个命令互不依赖，用 Promise.all 让它们**同时**发出去，谁也不用等谁。
 * 任何一个失败，整个 promise 就 reject——上面那两个 `.catch` 会接住。
 */
export async function readDatabase(): Promise<DatabaseInfo> {
  const [path, tables] = await Promise.all([
    invokeAuthed<string>('db_path'),
    invokeAuthed<string[]>('list_tables'),
  ])
  return { path, tables }
}

/**
 * 读回上一次存的布局（第 4 步）。
 * 返回 `null` = 从没存过（首次启动），**不是错误**；库读坏了才是 reject。
 */
export function readStoredLayout(): Promise<string | null> {
  return invokeAuthed<string | null>('load_layout')
}

/** 把布局写进库。Rust 侧参数叫 `layout_json` / `format_version`，这里必须用 camelCase。 */
export function writeStoredLayout(layoutJson: string, formatVersion: number): Promise<void> {
  return invokeAuthed<void>('save_layout', { layoutJson, formatVersion })
}

/** 数一数某张本地表里没被软删除的行（第 5 步：卡片取数的来源之一）。 */
/** 把某张表的某个**数值列**求和（列名由 Rust 侧白名单校验）。 */
export function sumColumn(table: string, column: string, filter?: string): Promise<number> {
  return invokeAuthed<number>(
    'sum_column',
    filter === undefined ? { table, column } : { table, column, filter },
  )
}

/** 数一张表有多少行；`filter` 是命名过滤（task 的 open/done 等），不传＝全部。 */
export function countRows(table: string, filter?: string): Promise<number> {
  return invokeAuthed<number>('count_rows', filter === undefined ? { table } : { table, filter })
}

/** 存一份组件定义（第 5 步）。Rust 侧会把它拆进 component 表的各列。 */
export function writeStoredDefinition(definitionJson: string): Promise<void> {
  return invokeAuthed<void>('save_definition', { definitionJson })
}

/** 读回所有组件定义（每条都是一段 JSON 字符串，交给 core 层校验）。 */
export function loadDefinitions(): Promise<string[]> {
  return invokeAuthed<string[]>('load_definitions')
}

/** 删一份组件定义（Rust 侧做软删除：行还在，只是标了删除时间）。 */
export function deleteStoredDefinition(id: string): Promise<void> {
  return invokeAuthed<void>('delete_definition', { id })
}

/** 一行数据：列名 → 值（SQLite 只有 null / 整数 / 实数 / 文本）。 */
export type Row = Record<string, string | number | boolean | null>

/** 一列：名字 ＋ 它是什么（"text" | "int" | "time" | "bool"）。 */
export type TableColumn = { name: string; kind: string }

/** 一张可查询表的白名单信息（**Rust 侧是唯一真相**）。 */
export type TableSchemaEntry = {
  columns: TableColumn[]
  defaultColumns: string[]
  defaultOrder: string
  /** 可用的**命名过滤**（不是任意条件）：如 task 的 all / open / done */
  filters: string[]
}

export type TableSchema = Record<string, TableSchemaEntry>

/** 问 Rust 要"能查哪些表、每张表有哪些列"。界面拿它生成下拉框（前端不许自己编列名）。 */
export function readTableSchema(): Promise<TableSchema> {
  return invokeAuthed<TableSchema>('table_schema')
}

/**
 * 一次查询（M1′）。字段名用 camelCase——Rust 侧 `QueryIn` 用 `rename_all` 接住。
 * 表名 / 列名 / 过滤名都会被 Rust 的白名单校验；编错会 reject，并把**能用的值**写在错误里。
 */
export type RowQuery = {
  table: string
  columns?: string[]
  filter?: string
  orderBy?: string | null
  descending?: boolean
  limit?: number
  /** 时间窗口（日历用）：按哪一列、左闭右开（微秒）。三样要么都给、要么都不给。 */
  rangeColumn?: string
  rangeFromUs?: number
  rangeToUs?: number
  /**
   * 等值过滤（Q27）：`{ source: "oc-usage" }` 这样。
   *
   * 为什么需要：采集结果都堆在 `collector_row` 一张表里，
   * 卡片如果只能"取最近 N 行再自己筛"，数据一多就会漏。
   */
  where?: Record<string, string>
}

export function queryRows(query: RowQuery): Promise<{ columns: string[]; rows: Row[] }> {
  return invokeAuthed<{ columns: string[]; rows: Row[] }>('query_rows', { spec: query })
}

/**
 * M1′：写入一条待办。Rust 侧参数是 `due_at_us`，这里传 camelCase。
 * 标题/id 的校验在 Rust（`NewTask::validate`），前端不重复实现一套规矩。
 */
export function createTask(input: {
  id: string
  title: string
  dueAtUs: number | null
}): Promise<void> {
  return invokeAuthed<void>('create_task', {
    id: input.id,
    title: input.title,
    dueAtUs: input.dueAtUs,
  })
}

/** M1′：勾选 / 取消勾选完成。 */
export function setTaskDone(input: { id: string; done: boolean }): Promise<void> {
  return invokeAuthed<void>('set_task_done', { id: input.id, done: input.done })
}

/** M1′：改一条待办的标题 / 截止时间。Rust 侧和新建共用同一套校验。 */
export function updateTask(input: {
  id: string
  title: string
  dueAtUs: number | null
}): Promise<void> {
  return invokeAuthed<void>('update_task', {
    id: input.id,
    title: input.title,
    dueAtUs: input.dueAtUs,
  })
}

/** M1′：删一条待办（Rust 侧软删除：行还在，只是标了删除时间）。 */
export function deleteTask(id: string): Promise<void> {
  return invokeAuthed<void>('delete_task', { id })
}

// ─────────────────────────── M2′ 同步 ───────────────────────────

/** 本机的表结构版本（迁移账本里最大的版本号）。数据包信封要用它。 */
export function readAppSchemaVersion(): Promise<number> {
  return invokeAuthed<number>('app_schema_version')
}

/** 一张表的整表内容：行是"列名 → 值"。 */
export type TableRowsJson = Record<string, (string | number | null)[]>

/**
 * 把六张同步表整表取出来（打包用）。
 *
 * **信封由 core 拼**（`core/sync/snapshot.ts`）——这里只负责把行拿回来，
 * 同步格式只有一个实现。
 */
export type ExportTablesResult = {
  appSchemaVersion: number
  tables: Record<string, Record<string, string | number | null>[]>
}

export function exportTables(): Promise<ExportTablesResult> {
  return invokeAuthed<ExportTablesResult>('export_tables')
}

/** 用数据包替换本地内容（换机恢复）。返回各表写入的行数。 */
export function restoreTables(
  tables: Record<string, Record<string, string | number | null>[]>,
): Promise<Record<string, number>> {
  return invokeAuthed<Record<string, number>>('restore_tables', { tables })
}

/** 本机同步进度（shape 与 core 的 `SyncState` 对齐，驼峰）。 */
export type SyncStateJson = {
  deviceId: string
  remoteEtag: string | null
  remoteVersion: number
  localVersion: number
  dirty: boolean
  lastSyncedAtUs: number | null
}

export function readSyncState(): Promise<SyncStateJson> {
  return invokeAuthed<SyncStateJson>('read_sync_state')
}

/** 写回同步进度（上传/下载成功后调）。 */
export function saveSyncState(state: SyncStateJson): Promise<void> {
  return invokeAuthed<void>('save_sync_state', {
    deviceId: state.deviceId,
    remoteEtag: state.remoteEtag,
    remoteVersion: state.remoteVersion,
    localVersion: state.localVersion,
    dirty: state.dirty,
    lastSyncedAtUs: state.lastSyncedAtUs,
  })
}

/** 一次 HTTP 请求的结果（Rust 侧发的）。 */
export type HttpResponseJson = {
  status: number
  /** 头名一律小写 */
  headers: Record<string, string>
  body: string
}

/**
 * **在 Rust 里发一次 HTTP**（M2′）。
 *
 * 为什么不让 WebView 自己 fetch：会撞 CORS（Origin 是 `http://localhost:1420` /
 * `tauri.localhost`），而 nginx/MinIO 没必要为我们开跨域。
 * 请求体只传文本：我们传/收的都是 JSON 数据包；真需要二进制时再谈 base64。
 */
export function syncHttp(request: {
  method: string
  url: string
  headers: Record<string, string>
  body: string | null
}): Promise<HttpResponseJson> {
  return invokeAuthed<HttpResponseJson>('sync_http', {
    method: request.method,
    url: request.url,
    headers: request.headers,
    body: request.body,
  })
}

/** 同步凭据（从应用数据目录的 `sync-credentials.json` 读，不入库、不入仓库）。 */
export type SyncCredentialsJson = {
  endpoint: string
  bucket: string
  region: string
  accessKeyId: string
  secretAccessKey: string
}

export function readSyncCredentials(): Promise<SyncCredentialsJson> {
  return invokeAuthed<SyncCredentialsJson>('read_sync_credentials')
}

/** AI 提供商凭据（应用数据目录的 `ai-credentials.json`；密钥不进仓库、不入库）。 */
export type AiCredentialsJson = {
  baseURL: string
  model: string
  apiKey: string
}

export function readAiCredentials(): Promise<AiCredentialsJson> {
  return invokeAuthed<AiCredentialsJson>('read_ai_credentials')
}
/** 读所有设置（键值都是字符串）。`setting` 表会跟着同步走。 */
export function readSettings(): Promise<Record<string, string>> {
  return invokeAuthed<Record<string, string>>('read_settings')
}

/** 写一条设置（upsert）。 */
export function writeSetting(key: string, value: string): Promise<void> {
  return invokeAuthed<void>('write_setting', { key, value })
}

/** 写入一批采集结果（P2）。表由内核写死，前端只给来源标识与行数据。 */
export function appendCollectorRows(source: string, rows: unknown[]): Promise<number> {
  return invokeAuthed<number>('append_collector_rows', {
    source,
    rowsJson: JSON.stringify(rows),
  })
}

/**
 * **由内核代发**的外部请求（采集器用）。
 *
 * 沙箱自己没有网络（CSP default-src none），所以"抓取"这件事必须经过内核；
 * 域名白名单在 Rust 侧校验，前端传的 allowHosts 只是"申请"，不是"许可"。
 */
export function fetchExternal(
  url: string,
  allowHosts: string[],
): Promise<{ status: number; contentType: string; text: string }> {
  return invokeAuthed<{ status: number; contentType: string; text: string }>(
    'fetch_external',
    { url, allowHosts },
  )
}


/** 一条采集计划（内核按 intervalSeconds 定时抓 url）。 */
export type CollectorPlan = {
  id: string
  name: string
  url: string
  allowHost: string
  source: string
  intervalSeconds: number
  enabled: boolean
  nextRunAtUs: number
  lastRunAtUs?: number | null
  lastStatus?: string | null
  lastRows?: number | null
  /** 连续失败次数（成功即清零） */
  failCount?: number
}

export function listCollectors(): Promise<CollectorPlan[]> {
  return invokeAuthed<CollectorPlan[]>('list_collectors')
}

export function saveCollector(plan: CollectorPlan): Promise<void> {
  return invokeAuthed<void>('save_collector', { plan })
}

export function deleteCollector(id: string): Promise<void> {
  return invokeAuthed<void>('delete_collector', { id })
}

export function runCollectorNow(id: string): Promise<number> {
  return invokeAuthed<number>('run_collector_now', { id })
}

export function recentCollectorRuns(limit = 20): Promise<
  { collectorId: string; startedAtUs: number; ok: boolean; rowsWritten: number; message: string | null }[]
> {
  return invokeAuthed('recent_collector_runs', { limit })
}


/** 配了凭据的主机（**只有主机名与头部名，不含值**）。 */
export function listCredentialSites(): Promise<{ host: string; headerNames: string[] }[]> {
  return invokeAuthed('list_credential_sites')
}

/** 保存某个主机的凭据（整体替换该主机的头部集合）。 */
export function saveCredential(host: string, headers: Record<string, string>): Promise<void> {
  return invokeAuthed<void>('save_credential', { host, headers })
}

export function deleteCredential(host: string): Promise<void> {
  return invokeAuthed<void>('delete_credential', { host })
}


/** 发一条测试通知（验收通知通道用）。 */
export function notifyTest(title: string, body: string): Promise<void> {
  return invokeAuthed<void>('notify_test', { title, body })
}

/** 读系统指标（CPU / 内存 / 网速）：给"自定义状态栏格子"用。 */
export function readSystemMetrics(): Promise<SystemMetrics> {
  return invokeAuthed<SystemMetrics>('read_system_metrics', {})
}

/** 电源 / 电池 / 网络状态（状态栏三格用）。 */
export type PowerStatus = {
  acOnline: boolean
  batteryPercent: number | null
  charging: boolean
  batteryMinutes: number | null
  networkOnline: boolean
}

export function readPowerStatus(): Promise<PowerStatus> {
  return invokeAuthed<PowerStatus>('read_power_status', {})
}

/** 任务栏上的一个按钮（消息检测探针用）。 */
export type TaskbarItem = {
  name: string
  itemStatus: string
  helpText: string
  automationId: string
  className: string
  controlType: number
  offscreen: boolean
  left: number
  top: number
  width: number
  height: number
  hwnd: string
  processName: string
}

/** 只读探针：列出任务栏按钮的名字 / ItemStatus / 进程名（开发期用，不轮询）。 */
export function probeTaskbar(): Promise<TaskbarItem[]> {
  return invokeAuthed<TaskbarItem[]>('taskbar_probe', {})
}

/** 看某个采集来源最近抓到了什么（采集器界面的「看返回」）。 */
export function collectorPreview(
  source: string,
): Promise<{ payloadJson: string; fetchedAtUs: number }[]> {
  return invokeAuthed<{ payloadJson: string; fetchedAtUs: number }[]>('collector_preview', { source })
}

/** 设置隐藏/显示窗口的全局快捷键（内核校验并注册，成功才落库）。 */
export function setToggleShortcut(spec: string): Promise<void> {
  return invokeAuthed<void>('set_toggle_shortcut', { spec })
}
