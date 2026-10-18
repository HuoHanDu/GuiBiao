import { createS3Client } from '../core/sync/s3-client'
import type { HttpTransport } from '../core/sync/s3-client'
import { buildSnapshot } from '../core/sync/snapshot'
import type { SnapshotEnvelope, SnapshotRow, SyncedTable } from '../core/sync/snapshot'
import { createSyncService } from '../core/sync/sync-service'
import type { SyncService, SyncState } from '../core/sync/sync-service'
import * as shell from '../shell/tauri'

/**
 * 同步的**装配层**（`src/data`：只有这一层碰 shell / 数据库）。
 *
 * core 里的三块拼图在这里接上真实世界：
 *   · `core/sync/snapshot`    —— 数据包格式（纯函数）
 *   · `core/sync/s3-client`   —— S3 条件写（HTTP 由**注入**的 transport 发）
 *   · `core/sync/sync-service`—— 编排（"远端变了就不许上传"那套规矩）
 *
 * 而 HTTP 走的是 **Rust**（`sync_http` 命令）：绕开 CORS，AK/SK 也不必交给 WebView。
 */

/** 数据包里的行类型（和 core 的 `SnapshotRow` 对齐）。 */
type RowJson = Record<string, string | number | null>

/**
 * Rust 侧发 HTTP —— core 要的那个 `HttpTransport`。
 *
 * 注意两处"形状转换"：
 *   · 请求体：core 给的是 `Uint8Array`，命令只收文本（我们的载荷都是 JSON 数据包）；
 *   · 响应体：Rust 回来的是文本，这里再编码成字节交回去。
 */
export const rustHttpTransport: HttpTransport = async (request) => {
  const response = await shell.syncHttp({
    method: request.method,
    url: request.url,
    headers: request.headers,
    body:
      request.body === undefined || request.body.length === 0
        ? null
        : new TextDecoder().decode(request.body),
  })
  return {
    status: response.status,
    headers: response.headers,
    bytes: new TextEncoder().encode(response.body),
  }
}

/** 读同步凭据（Rust 从应用数据目录读文件；密钥值只在这里出现，不写进任何日志）。 */
export async function loadSyncCredentials(): Promise<shell.SyncCredentialsJson> {
  return await shell.readSyncCredentials()
}

/** 本机同步状态（shell 的驼峰形状 ↔ core 的 `SyncState` 完全一致，直接透传）。 */
function statePort(): {
  read: () => Promise<SyncState>
  write: (next: SyncState) => Promise<void>
} {
  return {
    read: async () => {
      const state = await shell.readSyncState()
      return { ...state }
    },
    write: async (next) => {
      await shell.saveSyncState({
        deviceId: next.deviceId,
        remoteEtag: next.remoteEtag,
        remoteVersion: next.remoteVersion,
        localVersion: next.localVersion,
        dirty: next.dirty,
        lastSyncedAtUs: next.lastSyncedAtUs,
      })
    },
  }
}

/** 把库里的六张表整表取出来，打成数据包（信封由 core 拼，格式只有一个实现）。 */
async function exportSnapshot(deviceId: string, createdAtUtc: Date): Promise<SnapshotEnvelope> {
  const dump = await shell.exportTables()
  return buildSnapshot({
    appSchemaVersion: dump.appSchemaVersion,
    deviceId,
    createdAtUtc,
    tables: dump.tables as Partial<Record<SyncedTable, SnapshotRow[]>>,
  })
}

/** 用数据包**替换**本地内容（Rust 侧一个事务里做完，物理删除只发生在那里）。 */
async function restoreSnapshot(snapshot: SnapshotEnvelope): Promise<Record<string, number>> {
  return await shell.restoreTables(snapshot.tables as Record<string, RowJson[]>)
}

/**
 * 造一个能用的同步服务。每次调都重新读状态与表结构版本（同步是显式动作，不缓存）。
 * 凭据拿不到就抛，让人话错误显示在界面上。
 */
export async function createAppSyncService(): Promise<SyncService> {
  const credentials = await loadSyncCredentials()
  const localSchemaVersion = await shell.readAppSchemaVersion()

  const store = createS3Client(
    {
      endpoint: credentials.endpoint,
      bucket: credentials.bucket,
      objectKey: 'guibiao-blob',
      credentials: {
        accessKeyId: credentials.accessKeyId,
        secretAccessKey: credentials.secretAccessKey,
      },
      region: credentials.region,
    },
    rustHttpTransport,
  )

  const state = statePort()

  return createSyncService({
    store,
    state,
    exportSnapshot,
    restoreSnapshot,
    localSchemaVersion,
    now: () => new Date(),
    /** 第一次同步时给自己发个设备号（离线优先：身份在本地生成）。 */
    ensureDeviceId: async () => {
      const deviceId = `device-${crypto.randomUUID()}`
      const current = await state.read()
      await state.write({ ...current, deviceId })
      return deviceId
    },
  })
}
