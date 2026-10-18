import { createAppSyncService } from '../data/sync'
import { createAutoSync } from '../data/auto-sync'
import type { AutoSync, AutoSyncStatus } from '../data/auto-sync'

/**
 * 自动同步的**界面侧接线**（M2′ 收尾）。
 *
 * 为什么放一个模块级单例：写操作散落在很多地方（组件 store、布局自动保存、待办面板…），
 * 每处都去 create 一个调度器会变成"多个定时器一起上传"。这里保证**全场只有一个**。
 *
 * 分层：`ui`（这里）→ `data/auto-sync` → `data/sync` → `core/sync/*` → `shell`。
 * 反方向没有依赖，所以不会绕圈。
 */

const listeners = new Set<(status: AutoSyncStatus) => void>()
let instance: AutoSync | null = null
let latest: AutoSyncStatus = { kind: 'idle' }

function ensure(): AutoSync {
  if (instance === null) {
    instance = createAutoSync({ service: createAppSyncService }, (status) => {
      latest = status
      for (const listener of listeners) listener(status)
    })
  }
  return instance
}

/** 订阅自动同步状态（订阅时先给一次当前值，免得状态条空着）。 */
export function subscribeAutoSync(listener: (status: AutoSyncStatus) => void): () => void {
  listeners.add(listener)
  listener(latest)
  return () => {
    listeners.delete(listener)
  }
}

/** 本地刚写过东西：安排一次（防抖）自动上传。写操作之后调它就行。 */
export function requestAutoSync(): void {
  ensure().schedule()
}

/** 启动时跑一次**只读**检查（远端有没有更新的版本），绝不下载。 */
export async function runStartupSyncCheck(): Promise<AutoSyncStatus> {
  return await ensure().checkOnStart()
}

/** 当前状态（面板想知道"现在在干嘛"）。 */
export function autoSyncStatus(): AutoSyncStatus {
  return latest
}
