import type { RemoteCheck, SyncOutcome, SyncService } from '../core/sync/sync-service'

/**
 * **自动同步调度器**（M2′ 收尾：让同步"不用管"）。
 *
 * 三条规矩：
 *   1. **只在本地"脏"时才上传**（没有未上传改动就什么都不做，省流量也省服务端）；
 *   2. **防抖**：连续写多下只传一次（默认 4 秒）；
 *   3. **失败不自动重试轰炸**：出错只是把状态显示出来，等用户下一次改动再试。
 *
 * 启动时只做**只读检查**（`checkOnStart`）：报告"远端有没有更新的版本"，**绝不自动下载**——
 * 悄悄替换用户正看着的库是危险动作。
 */

export type AutoSyncStatus =
  | { kind: 'idle' }
  | { kind: 'pending' }
  | { kind: 'uploading' }
  | { kind: 'uploaded'; bytes: number; etag: string | null }
  | { kind: 'up-to-date'; remoteEtag: string }
  | { kind: 'remote-newer'; remoteEtag: string; localDirty: boolean }
  | { kind: 'diverged'; message: string }
  /** 还没法同步：没有凭据、或者连不上 */
  | { kind: 'disabled'; message: string }
  | { kind: 'failed'; message: string }

type SyncLike = Pick<SyncService, 'upload' | 'describeState' | 'checkRemote'>

export type AutoSyncDeps = {
  /** 取一次同步服务；没有凭据/连不上时会**抛错**（调度器会显示成 disabled） */
  service: () => Promise<SyncLike>
  debounceMs?: number
}

export type AutoSync = {
  /** 本地刚写过东西：安排一次（防抖）自动上传 */
  schedule: () => void
  /** 启动时跑一次：只 HEAD，不下载 */
  checkOnStart: () => Promise<AutoSyncStatus>
  status: () => AutoSyncStatus
  dispose: () => void
}

export const DEFAULT_DEBOUNCE_MS = 4000

function describe(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

export function createAutoSync(
  deps: AutoSyncDeps,
  onChange: (status: AutoSyncStatus) => void = () => {},
): AutoSync {
  const debounceMs = deps.debounceMs ?? DEFAULT_DEBOUNCE_MS
  let timer: ReturnType<typeof setTimeout> | null = null
  let running = false
  let again = false
  let current: AutoSyncStatus = { kind: 'idle' }
  let disposed = false

  function emit(next: AutoSyncStatus): void {
    current = next
    onChange(next)
  }

  function clearTimer(): void {
    if (timer !== null) {
      clearTimeout(timer)
      timer = null
    }
  }

  async function runUpload(): Promise<void> {
    if (disposed) return
    if (running) {
      // 上一轮还没完：记一笔，完了再来一次（合并成一次，不排队堆积）
      again = true
      return
    }
    running = true
    try {
      const service = await deps.service()
      const state = await service.describeState()
      if (!state.dirty) {
        emit({ kind: 'idle' })
        return
      }

      emit({ kind: 'uploading' })
      const outcome: SyncOutcome = await service.upload()
      if (disposed) return

      switch (outcome.kind) {
        case 'uploaded':
          emit({ kind: 'uploaded', bytes: outcome.bytes, etag: outcome.remoteEtag })
          break
        case 'diverged':
          // 远端也被改过：**不再自动重试**，等用户去面板里处理
          emit({ kind: 'diverged', message: outcome.message })
          break
        case 'up-to-date':
          emit({ kind: 'up-to-date', remoteEtag: outcome.remoteEtag ?? '' })
          break
        case 'failed':
          emit({ kind: 'failed', message: outcome.message })
          break
        case 'no-remote-object':
        case 'downloaded':
          // 自动上传不该出现这两种结果；真出现了就当成"没事"
          emit({ kind: 'idle' })
          break
      }
    } catch (error) {
      // 没有凭据 / 网络不通：如实显示，不重试
      emit({ kind: 'disabled', message: describe(error) })
    } finally {
      running = false
      if (again && !disposed) {
        again = false
        schedule()
      }
    }
  }

  function schedule(): void {
    if (disposed) return
    clearTimer()
    emit({ kind: 'pending' })
    timer = setTimeout(() => {
      timer = null
      void runUpload()
    }, debounceMs)
  }

  async function checkOnStart(): Promise<AutoSyncStatus> {
    let result: AutoSyncStatus
    try {
      const service = await deps.service()
      const check: RemoteCheck = await service.checkRemote()
      switch (check.kind) {
        case 'no-remote-object':
        case 'up-to-date':
          result = check.kind === 'up-to-date' ? { kind: 'up-to-date', remoteEtag: check.remoteEtag } : { kind: 'idle' }
          break
        case 'remote-newer':
          result = {
            kind: 'remote-newer',
            remoteEtag: check.remoteEtag,
            localDirty: check.localDirty,
          }
          break
        case 'failed':
          result = { kind: 'failed', message: check.message }
          break
      }
    } catch (error) {
      result = { kind: 'disabled', message: describe(error) }
    }
    emit(result)
    return result
  }

  return {
    schedule,
    checkOnStart,
    status: () => current,
    dispose() {
      disposed = true
      clearTimer()
    },
  }
}

/** 状态 → 一句人话（状态条与面板共用）。 */
export function describeAutoSync(status: AutoSyncStatus): string {
  switch (status.kind) {
    case 'idle':
      return '无待上传变更'
    case 'pending':
      return '存在待上传变更，即将自动同步'
    case 'uploading':
      return '正在自动上传…'
    case 'uploaded':
      return `已自动上传 ${status.bytes} 字节`
    case 'up-to-date':
      return '远端与本地一致'
    case 'remote-newer':
      return status.localDirty ? '远端存在新版本（与本地变更冲突，请在同步面板处理）' : '远端存在新版本（可在同步面板恢复）'
    case 'diverged':
      return '检测到同步冲突，已暂停自动上传'
    case 'disabled':
      return '同步不可用'
    case 'failed':
      return '自动上传失败'
  }
}
