/**
 * 同步编排（规格 §7 ＋ 旧 ADR-0002 / 旧 `sync_service.dart` 的移植）。
 *
 * **只有一条硬规矩，但它是硬性的：任何方向都不静默覆盖。**
 * - 远端变了而本地也脏 → 判为**分叉**，什么都不做，交给人决定（自动合并是以后的事）；
 * - 上传一律带 `If-Match`（上次拿到的 ETag），不匹配就放弃，绝不用本地盖掉远端；
 * - "换一台电脑恢复"是**显式动作**（`download()`），因为它会替换本地内容。
 *
 * 这一层同样是纯逻辑：对象存储（`S3Client`）、取行/写行、状态存取都是注入进来的，
 * 所以"分叉到底会不会误上传"这种事可以在单测里钉死。
 */

import type { RemoteHead, S3Client, UploadResult } from './s3-client'
import type { SnapshotEnvelope } from './snapshot'

/**
 * 本机的同步进度。**不进数据包**（见 `snapshot.ts` 的说明）：
 * 它是每台设备自己的账，跟着数据包走会把另一台设备的进度覆盖掉。
 */
export type SyncState = {
  /** 本机设备号（首次同步时生成，之后一直用） */
  deviceId: string
  /** 上次见到的远端 ETag；null = 还没跟远端打过交道 */
  remoteEtag: string | null
  /** 远端版本序号（每成功上传/下载 +1，用来给人看） */
  remoteVersion: number
  /** 本机版本序号 */
  localVersion: number
  /** 本地有没有"还没上传的改动" */
  dirty: boolean
  lastSyncedAtUs: number | null
}

export const EMPTY_SYNC_STATE: SyncState = {
  deviceId: '',
  remoteEtag: null,
  remoteVersion: 0,
  localVersion: 0,
  dirty: false,
  lastSyncedAtUs: null,
}

export type SyncOutcome =
  | { kind: 'up-to-date'; remoteEtag: string | null }
  | { kind: 'uploaded'; remoteEtag: string | null; bytes: number }
  | { kind: 'downloaded'; remoteEtag: string | null; counts: Record<string, number> }
  | { kind: 'diverged'; message: string; remoteEtag: string | null }
  | { kind: 'no-remote-object' }
  | { kind: 'failed'; message: string }

/**
 * **只读**的远端检查结果（启动时用）。
 *
 * 和 `pullIfRemoteChanged` 的区别：它**只 HEAD，不下载**。
 * 启动时自动替换本地内容是危险动作（用户可能正打开着窗口不知情），所以启动只报告"远端有没有更新的版本"。
 */
export type RemoteCheck =
  | { kind: 'no-remote-object' }
  | { kind: 'up-to-date'; remoteEtag: string }
  | { kind: 'remote-newer'; remoteEtag: string; localDirty: boolean }
  | { kind: 'failed'; message: string }

export type SyncServiceDeps = {
  store: Pick<S3Client, 'head' | 'download' | 'upload'>
  state: {
    read: () => Promise<SyncState>
    write: (next: SyncState) => Promise<void>
  }
  /** 取本地数据打成包（由 data 层实现：它才碰得到 SQLite） */
  exportSnapshot: (deviceId: string, createdAtUtc: Date) => Promise<SnapshotEnvelope>
  /** 用数据包**替换**本地内容（恢复语义），返回各表写入行数 */
  restoreSnapshot: (snapshot: SnapshotEnvelope) => Promise<Record<string, number>>
  /** 本机表结构版本（Rust 侧的迁移账本） */
  localSchemaVersion: number
  now: () => Date
  /** 第一次同步时生成设备号（由调用方决定怎么生成/存哪） */
  ensureDeviceId: () => Promise<string>
}

export type SyncService = {
  upload: (options?: { force?: boolean }) => Promise<SyncOutcome>
  pullIfRemoteChanged: () => Promise<SyncOutcome>
  download: () => Promise<SyncOutcome>
  /** 只 HEAD，报告"远端有没有更新的版本"（启动时用，不动本地） */
  checkRemote: () => Promise<RemoteCheck>
  markDirty: () => Promise<void>
  describeState: () => Promise<SyncState>
}

function describe(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

export function createSyncService(deps: SyncServiceDeps): SyncService {
  const { store, state } = deps

  async function recordUploaded(etag: string | null, atUtc: Date): Promise<void> {
    const current = await state.read()
    await state.write({
      ...current,
      remoteEtag: etag,
      remoteVersion: current.remoteVersion + 1,
      localVersion: current.localVersion + 1,
      dirty: false,
      lastSyncedAtUs: atUtc.getTime() * 1000,
    })
  }

  async function recordDownloaded(etag: string | null, atUtc: Date): Promise<void> {
    const current = await state.read()
    await state.write({
      ...current,
      remoteEtag: etag,
      remoteVersion: current.remoteVersion + 1,
      dirty: false,
      lastSyncedAtUs: atUtc.getTime() * 1000,
    })
  }

  return {
    /**
     * 上传本地数据包（条件写）。
     * `force` 只在用户明确说"以本地为准、覆盖远端"时用（界面上暂时不提供）。
     */
    async upload(options = {}) {
      try {
        const force = options.force === true
        const current = await state.read()

        // 先看远端：远端有对象、而它的 ETag 不是我们记的那个，说明另一台设备改过 →
        // **绝不能上传**（否则就是用本地盖掉远端）。
        const head: RemoteHead | null = await store.head()
        if (!force && head !== null && head.etag !== current.remoteEtag) {
          return {
            kind: 'diverged',
            message:
              `远端已更新（远端 ETag=${head.etag ?? '未知'}，本地记录=${current.remoteEtag ?? '无'}）；` +
              '为避免覆盖，本次没有上传。',
            remoteEtag: head.etag,
          }
        }

        const deviceId = current.deviceId === '' ? await deps.ensureDeviceId() : current.deviceId
        const now = deps.now()
        const snapshot = await deps.exportSnapshot(deviceId, now)
        const bytes = new TextEncoder().encode(JSON.stringify(snapshot))

        // 有条件可依时才带 If-Match：远端还没有对象（或用户要求 force）时**不带**，
        // 那在 S3 的语义里就是"无条件写"。
        const uploadOptions =
          force || current.remoteEtag === null ? {} : { ifMatch: current.remoteEtag }
        const result: UploadResult = await store.upload(bytes, uploadOptions)

        if (result.status === 'ok') {
          await recordUploaded(result.etag, now)
          return { kind: 'uploaded', remoteEtag: result.etag, bytes: bytes.length }
        }
        if (result.status === 'conflict') {
          // 条件写被拒：**不改状态、不重试覆盖** —— 这就是"不静默覆盖"。
          return {
            kind: 'diverged',
            message: `条件写被服务端拒绝（版本不匹配）；本次没有上传任何内容。${result.message}`,
            remoteEtag: head?.etag ?? null,
          }
        }
        return { kind: 'failed', message: result.message }
      } catch (error) {
        return { kind: 'failed', message: describe(error) }
      }
    },

    /** 只在"远端变了、而本地没有未上传改动"时才下载（安全的方向）。 */
    async pullIfRemoteChanged() {
      try {
        const head = await store.head()
        if (head === null) return { kind: 'no-remote-object' }

        const current = await state.read()
        if (current.remoteEtag !== null && current.remoteEtag === head.etag) {
          return { kind: 'up-to-date', remoteEtag: head.etag }
        }
        if (current.dirty) {
          // 本地有没上传的改动，远端也变了 → 分叉，不自动合并。
          return {
            kind: 'diverged',
            message: '本地有未上传的改动，远端也变了；这个版本不做自动合并，请人工决定以哪边为准。',
            remoteEtag: head.etag,
          }
        }
        return await this.download()
      } catch (error) {
        return { kind: 'failed', message: describe(error) }
      }
    },

    /** 下载并**替换**本地内容 —— 这条就是"换一台电脑恢复数据"。 */
    async download() {
      try {
        const payload = await store.download()
        if (payload === null) return { kind: 'no-remote-object' }

        const { parseSnapshot, decodeSnapshotBytes } = await import('./snapshot')
        const parsed = parseSnapshot(decodeSnapshotBytes(payload.bytes), {
          localSchemaVersion: deps.localSchemaVersion,
        })
        if (!parsed.ok) {
          return {
            kind: 'failed',
            message: `数据包读不懂：${parsed.reason}${parsed.detail === undefined ? '' : `（${parsed.detail}）`}`,
          }
        }

        const counts = await deps.restoreSnapshot(parsed.snapshot)
        await recordDownloaded(payload.etag, deps.now())
        return { kind: 'downloaded', remoteEtag: payload.etag, counts }
      } catch (error) {
        return { kind: 'failed', message: describe(error) }
      }
    },

    /** 本地写操作之后调它：标记"有未上传的改动"。 */
    async markDirty() {
      const current = await state.read()
      await state.write({ ...current, dirty: true })
    },

    /**
     * 只读检查：远端现在是什么版本？本机跟上没有？
     * **绝不下载、绝不写本地库**——启动时自动替换内容是危险动作。
     */
    async checkRemote() {
      try {
        const head = await store.head()
        if (head === null) return { kind: 'no-remote-object' }

        const current = await state.read()
        if (head.etag !== null && current.remoteEtag === head.etag) {
          return { kind: 'up-to-date', remoteEtag: head.etag }
        }
        return {
          kind: 'remote-newer',
          remoteEtag: head.etag ?? '',
          localDirty: current.dirty,
        }
      } catch (error) {
        return { kind: 'failed', message: describe(error) }
      }
    },

    async describeState() {
      return await state.read()
    },
  }
}
