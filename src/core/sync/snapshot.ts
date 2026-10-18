/**
 * 数据包（快照）的编解码 —— **同步格式的唯一实现**（规格 §7 ／ 旧 ADR-0002）。
 *
 * 移植自 `docs/legacy/reference-code/sync/snapshot.dart`，设计要点照旧：
 * - 表内容**按列原样序列化**（列名即字段名）：同步格式不受持久化细节影响，
 *   将来给表加列时，老数据包照样能读（缺的列交给默认值/NULL）。
 * - 信封里有 `formatVersion`（信封结构）与 `appSchemaVersion`（表结构）两个版本号，各自演进。
 * - `cipher.alg` 现在恒为 `"none"`：加密先留接口（旧 OQ-7），
 *   将来加密只改"序列化之后 → 上传之前"这一层。
 * - **`sync_state` 不进数据包**：它是每台设备自己的同步进度（ETag/脏标记/设备号），
 *   跟着数据包走会把另一台设备的进度覆盖掉。
 *
 * 这一层是纯函数：不碰 SQLite、不碰网络。取行/写行由调用方（data 层与 Rust）负责。
 */

/** 数据包格式标识（不要改：改了旧数据包就认不出来了）。 */
export const SNAPSHOT_FORMAT = 'guibiao.snapshot'

/** 信封结构版本。 */
export const SNAPSHOT_FORMAT_VERSION = 1

/**
 * 会被打包同步的表（表名用单数，见 CONTEXT.md 的命名约定）。
 *
 * 为什么有 `component` 和 `workspace`：组件定义与工作台布局都是**用户的数据**，
 * 换机恢复时当然要跟着回来。
 */
export const SYNCED_TABLES = [
  'area',
  'task',
  'event',
  'component',
  'setting',
  'workspace',
] as const

/**
 * **明确不进数据包**的表，以及理由（写成代码，免得将来有人"顺手"加进去）：
 * - `schema_migration`：本机的迁移账本，远端包里的它对本机没有意义；
 * - `sync_state`：本机自己的同步进度（换台机器就该从头同步）。
 */
export const UNSYNCED_TABLES = ['schema_migration', 'sync_state'] as const

export type SyncedTable = (typeof SYNCED_TABLES)[number]

/** SQLite 能存的值（行就是"列名 → 值"的扁平对象）。 */
export type SnapshotValue = string | number | null
export type SnapshotRow = Record<string, SnapshotValue>

export type SnapshotEnvelope = {
  format: typeof SNAPSHOT_FORMAT
  formatVersion: number
  appSchemaVersion: number
  deviceId: string
  /** ISO-8601（UTC）。给人看的时间，不参与排序。 */
  createdAt: string
  cipher: { alg: 'none' }
  tables: Record<string, SnapshotRow[]>
}

/** 读不懂数据包的原因（每一种都有对应的人话，见 `SNAPSHOT_FAILURE_TEXT`）。 */
export type SnapshotFailure =
  | 'empty'
  | 'not-json'
  | 'not-object'
  | 'wrong-format'
  | 'future-format'
  | 'future-schema'
  | 'missing-schema'
  | 'missing-device'
  | 'missing-tables'
  | 'bad-tables'
  | 'unknown-table'
  | 'bad-row'
  | 'unsupported-cipher'

export const SNAPSHOT_FAILURE_TEXT: Record<SnapshotFailure, string> = {
  empty: '数据包是空的',
  'not-json': '数据包不是合法 JSON',
  'not-object': '数据包的根节点不是一个对象',
  'wrong-format': '这不是圭表数据包（format 字段对不上）',
  'future-format': '数据包的信封版本比本机新，请先升级客户端',
  'future-schema': '数据包来自更新版本的客户端（表结构更新），不支持降级读取，请先升级客户端',
  'missing-schema': '数据包缺少表结构版本号（appSchemaVersion）',
  'missing-device': '数据包缺少设备号（deviceId）',
  'missing-tables': '数据包缺少表内容（tables）',
  'bad-tables': '数据包的表内容形状不对（应该是一张张行数组）',
  'unknown-table': '数据包里有一张本机不认识的表',
  'bad-row': '数据包里有一行不是"列名 → 值"的形状',
  'unsupported-cipher': '数据包是加密的，这个版本还不会解密',
}

export type SnapshotParseResult =
  | { ok: true; snapshot: SnapshotEnvelope }
  | { ok: false; reason: SnapshotFailure; detail?: string }

/** 造一份数据包（纯函数：行由调用方取好递进来）。 */
export function buildSnapshot(input: {
  appSchemaVersion: number
  deviceId: string
  createdAtUtc: Date
  tables: Partial<Record<SyncedTable, SnapshotRow[]>>
}): SnapshotEnvelope {
  const tables: Record<string, SnapshotRow[]> = {}
  for (const table of SYNCED_TABLES) {
    tables[table] = input.tables[table] ?? []
  }
  return {
    format: SNAPSHOT_FORMAT,
    formatVersion: SNAPSHOT_FORMAT_VERSION,
    appSchemaVersion: input.appSchemaVersion,
    deviceId: input.deviceId,
    createdAt: input.createdAtUtc.toISOString(),
    cipher: { alg: 'none' },
    tables,
  }
}

/** 编码成 UTF-8 字节（上传用）。 */
export function encodeSnapshot(snapshot: SnapshotEnvelope): Uint8Array {
  return new TextEncoder().encode(JSON.stringify(snapshot))
}

/** 字节 → 文本（下载后先解码，再解析）。 */
export function decodeSnapshotBytes(bytes: Uint8Array): string {
  return new TextDecoder().decode(bytes)
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/**
 * 解析并校验数据包。**读不懂就返回原因，不抛异常**（和布局/组件定义一个风格）：
 * 上层可以把原因直接显示给人看，也可以选择"跳过这一包"。
 */
export function parseSnapshot(
  raw: string,
  options: { localSchemaVersion: number },
): SnapshotParseResult {
  if (raw.trim() === '') return { ok: false, reason: 'empty' }

  let value: unknown
  try {
    value = JSON.parse(raw)
  } catch {
    return { ok: false, reason: 'not-json' }
  }
  if (!isPlainObject(value)) return { ok: false, reason: 'not-object' }

  if (value.format !== SNAPSHOT_FORMAT) {
    return { ok: false, reason: 'wrong-format', detail: String(value.format ?? '(缺失)') }
  }

  const formatVersion = value.formatVersion
  if (typeof formatVersion !== 'number' || !Number.isInteger(formatVersion)) {
    return { ok: false, reason: 'future-format', detail: `formatVersion=${String(formatVersion)}` }
  }
  if (formatVersion > SNAPSHOT_FORMAT_VERSION) {
    return {
      ok: false,
      reason: 'future-format',
      detail: `${formatVersion} > ${SNAPSHOT_FORMAT_VERSION}`,
    }
  }

  const appSchemaVersion = value.appSchemaVersion
  if (typeof appSchemaVersion !== 'number' || !Number.isInteger(appSchemaVersion)) {
    return { ok: false, reason: 'missing-schema' }
  }
  if (appSchemaVersion > options.localSchemaVersion) {
    return {
      ok: false,
      reason: 'future-schema',
      detail: `数据包 v${appSchemaVersion} > 本机 v${options.localSchemaVersion}`,
    }
  }

  const deviceId = value.deviceId
  if (typeof deviceId !== 'string' || deviceId.trim() === '') {
    return { ok: false, reason: 'missing-device' }
  }

  if (isPlainObject(value.cipher) && value.cipher.alg !== 'none') {
    return { ok: false, reason: 'unsupported-cipher', detail: String(value.cipher.alg) }
  }

  if (!isPlainObject(value.tables)) return { ok: false, reason: 'missing-tables' }

  const tables: Record<string, SnapshotRow[]> = {}
  for (const [name, rows] of Object.entries(value.tables)) {
    if (!(SYNCED_TABLES as readonly string[]).includes(name)) {
      return { ok: false, reason: 'unknown-table', detail: name }
    }
    if (!Array.isArray(rows)) return { ok: false, reason: 'bad-tables', detail: name }
    const cleaned: SnapshotRow[] = []
    for (const row of rows) {
      if (!isPlainObject(row)) return { ok: false, reason: 'bad-row', detail: `${name} 里有一行不是对象` }
      const entry: SnapshotRow = {}
      for (const [column, cell] of Object.entries(row)) {
        if (cell !== null && typeof cell !== 'string' && typeof cell !== 'number') {
          return { ok: false, reason: 'bad-row', detail: `${name}.${column}` }
        }
        entry[column] = cell
      }
      cleaned.push(entry)
    }
    tables[name] = cleaned
  }

  return {
    ok: true,
    snapshot: {
      format: SNAPSHOT_FORMAT,
      formatVersion,
      appSchemaVersion,
      deviceId,
      createdAt: typeof value.createdAt === 'string' ? value.createdAt : '',
      cipher: { alg: 'none' },
      tables,
    },
  }
}

/** 数据包里各表有多少行（显示/日志用）。 */
export function snapshotCounts(snapshot: SnapshotEnvelope): Record<string, number> {
  const counts: Record<string, number> = {}
  for (const [table, rows] of Object.entries(snapshot.tables)) counts[table] = rows.length
  return counts
}
