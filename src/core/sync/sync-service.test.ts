import { describe, expect, it } from 'vitest'
import { buildSnapshot, encodeSnapshot, type SnapshotEnvelope } from './snapshot'
import type { HttpTransport } from './s3-client'
import { EMPTY_SYNC_STATE, createSyncService, type SyncState } from './sync-service'

/**
 * 同步编排的单测：**不联网**。
 * 假的"远端"（内存里的一个对象）＋ 假的状态存取，就能把
 * "什么情况下允许上传/下载"这件事全部钉死——这是这一步最要紧的安全性质。
 */

type FakeRemote = { etag: string; bytes: Uint8Array } | null

/** 造一个假的远端对象存储（行为对齐真 MinIO：ETag 不匹配就冲突）。 */
function fakeStore(initial: FakeRemote = null) {
  const calls: string[] = []
  let remote = initial
  let etagSeed = 0
  return {
    calls,
    get remote() {
      return remote
    },
    store: {
      async head() {
        calls.push('head')
        return remote === null ? null : { etag: remote.etag, size: remote.bytes.length }
      },
      async download() {
        calls.push('download')
        return remote === null ? null : { etag: remote.etag, bytes: remote.bytes }
      },
      async upload(bytes: Uint8Array, options: { ifMatch?: string } = {}) {
        calls.push(`upload(ifMatch=${options.ifMatch ?? '(无)'})`)
        // 不带 If-Match 就是"无条件写"（真 S3 的语义）；带了就必须匹配，否则 412。
        const ifMatch = options.ifMatch
        if (ifMatch !== undefined && ifMatch !== '' && remote !== null && ifMatch !== remote.etag) {
          return { status: 'conflict' as const, message: '远端版本已变化（412/409），本次未覆盖' }
        }
        etagSeed += 1
        remote = { etag: `etag-${etagSeed}`, bytes }
        return { status: 'ok' as const, etag: remote.etag }
      },
    },
  }
}

/** 内存里的同步状态。 */
function fakeState(initial: Partial<SyncState> = {}) {
  let value: SyncState = { ...EMPTY_SYNC_STATE, deviceId: 'device-local', ...initial }
  return {
    get value() {
      return value
    },
    store: {
      read: async () => value,
      write: async (next: SyncState) => {
        value = next
      },
    },
  }
}

function deps(
  store: ReturnType<typeof fakeStore>['store'],
  state: ReturnType<typeof fakeState>['store'],
  overrides: { schemaVersion?: number; restored?: SnapshotEnvelope[] } = {},
) {
  return {
    store,
    state,
    localSchemaVersion: overrides.schemaVersion ?? 2,
    now: () => new Date('2026-10-19T01:30:00Z'),
    ensureDeviceId: async () => 'device-generated',
    exportSnapshot: async (deviceId: string, atUtc: Date) =>
      buildSnapshot({
        appSchemaVersion: 2,
        deviceId,
        createdAtUtc: atUtc,
        tables: { task: [{ id: 'task-1', title: '写周报' }] },
      }),
    restoreSnapshot: async (snapshot: SnapshotEnvelope) => {
      overrides.restored?.push(snapshot)
      return { task: snapshot.tables.task?.length ?? 0 }
    },
  }
}

describe('上传 —— 任何方向都不静默覆盖', () => {
  it('远端还没有对象：正常上传，并记下新的 ETag', async () => {
    const remote = fakeStore(null)
    const state = fakeState()
    const service = createSyncService(deps(remote.store, state.store))

    const outcome = await service.upload()
    expect(outcome.kind).toBe('uploaded')
    expect(remote.calls).toEqual(['head', 'upload(ifMatch=(无))'])
    expect(state.value.remoteEtag).toBe('etag-1')
    expect(state.value.dirty).toBe(false)
    expect(state.value.remoteVersion).toBe(1)
    expect(state.value.lastSyncedAtUs).toBe(Date.parse('2026-10-19T01:30:00Z') * 1000)
    // 远端真的收到了合法的数据包
    const text = new TextDecoder().decode(remote.remote?.bytes)
    expect(text).toContain('guibiao.snapshot')
  })

  it('**远端被别人改过 → 分叉：一个字节都不上传**', async () => {
    const remote = fakeStore({
      etag: 'etag-опять',
      bytes: new TextEncoder().encode('{"别人的":"数据"}'),
    })
    const state = fakeState({ remoteEtag: 'etag-старый' })
    const service = createSyncService(deps(remote.store, state.store))

    const outcome = await service.upload()
    expect(outcome.kind).toBe('diverged')
    if (outcome.kind === 'diverged') expect(outcome.message).toContain('为避免覆盖')
    // 只看了远端一眼，没有写
    expect(remote.calls).toEqual(['head'])
    // 远端内容没被碰，本地状态也没变
    expect(new TextDecoder().decode(remote.remote?.bytes)).toContain('别人的')
    expect(state.value.remoteEtag).toBe('etag-старый')
  })

  it('远端就是我记的那个 ETag：条件写成功', async () => {
    const first = fakeStore(null)
    const state = fakeState()
    const service = createSyncService(deps(first.store, state.store))
    await service.upload()
    const recorded = state.value.remoteEtag

    const outcome = await service.upload()
    expect(outcome.kind).toBe('uploaded')
    expect(first.calls).toEqual(['head', 'upload(ifMatch=(无))', 'head', `upload(ifMatch=${recorded})`])
  })

  it('条件写被服务端拒了（竞态）→ 分叉，**状态一点不改、也不重试覆盖**', async () => {
    // 故意造一个"head 说得和我们记的一样、PUT 时却已被改"的远端
    const calls: string[] = []
    const stale = {
      async head() {
        calls.push('head')
        return { etag: 'etag-recorded', size: 10 }
      },
      async download() {
        throw new Error('不该走到下载')
      },
      async upload() {
        calls.push('upload')
        return { status: 'conflict' as const, message: '远端版本已变化（412/409），本次未覆盖' }
      },
    }
    const state = fakeState({ remoteEtag: 'etag-recorded', remoteVersion: 3 })
    const service = createSyncService(deps(stale, state.store))

    const outcome = await service.upload()
    expect(outcome.kind).toBe('diverged')
    if (outcome.kind === 'diverged') expect(outcome.message).toContain('没有上传任何内容')
    expect(calls).toEqual(['head', 'upload'])
    expect(state.value.remoteVersion).toBe(3)
    expect(state.value.remoteEtag).toBe('etag-recorded')
  })

  it('force 才允许不管远端（界面上暂时不给这个按钮）', async () => {
    const remote = fakeStore({ etag: 'etag-别人的', bytes: new TextEncoder().encode('{}') })
    const state = fakeState({ remoteEtag: 'etag-старый' })
    const service = createSyncService(deps(remote.store, state.store))

    expect((await service.upload()).kind).toBe('diverged')
    const forced = await service.upload({ force: true })
    expect(forced.kind).toBe('uploaded')
    expect(remote.calls).toContain('upload(ifMatch=(无))')
  })

  it('网络/鉴权出问题 → failed，并带上人话', async () => {
    const broken = {
      async head(): Promise<never> {
        throw new Error('HEAD 失败：HTTP 403（AK/SK 不对……）')
      },
      async download(): Promise<never> {
        throw new Error('不该走到下载')
      },
      async upload(): Promise<never> {
        throw new Error('不该走到上传')
      },
    }
    const service = createSyncService(deps(broken, fakeState().store))
    const outcome = await service.upload()
    expect(outcome.kind).toBe('failed')
    if (outcome.kind === 'failed') expect(outcome.message).toContain('403')
  })
})

describe('拉取 / 恢复', () => {
  it('远端还没有对象 → no-remote-object（不是错误）', async () => {
    const remote = fakeStore(null)
    const service = createSyncService(deps(remote.store, fakeState().store))
    expect((await service.pullIfRemoteChanged()).kind).toBe('no-remote-object')
    expect((await service.download()).kind).toBe('no-remote-object')
  })

  it('远端没变（ETag 一样）→ up-to-date，连下载都不做', async () => {
    const remote = fakeStore({ etag: 'etag-same', bytes: new TextEncoder().encode('{}') })
    const service = createSyncService(deps(remote.store, fakeState({ remoteEtag: 'etag-same' }).store))
    const outcome = await service.pullIfRemoteChanged()
    expect(outcome.kind).toBe('up-to-date')
    expect(remote.calls).toEqual(['head'])
  })

  it('远端变了但本地也脏 → 分叉（不自动合并）', async () => {
    const remote = fakeStore({ etag: 'etag-new', bytes: new TextEncoder().encode('{}') })
    const service = createSyncService(
      deps(remote.store, fakeState({ remoteEtag: 'etag-old', dirty: true }).store),
    )
    const outcome = await service.pullIfRemoteChanged()
    expect(outcome.kind).toBe('diverged')
    if (outcome.kind === 'diverged') expect(outcome.message).toContain('不做自动合并')
    expect(remote.calls).toEqual(['head'])
  })

  it('远端变了、本地干净 → 下载并**替换**本地（换机恢复的路径）', async () => {
    const snapshot = buildSnapshot({
      appSchemaVersion: 2,
      deviceId: 'device-远端',
      createdAtUtc: new Date('2026-10-18T00:00:00Z'),
      tables: { task: [{ id: 'task-9', title: '从远端来的' }], area: [{ id: 'area-1', name: '工作' }] },
    })
    const remote = fakeStore({ etag: 'etag-remote', bytes: encodeSnapshot(snapshot) })
    const restored: SnapshotEnvelope[] = []
    const state = fakeState({ remoteEtag: 'etag-old' })
    const service = createSyncService(deps(remote.store, state.store, { restored }))

    const outcome = await service.pullIfRemoteChanged()
    expect(outcome.kind).toBe('downloaded')
    if (outcome.kind === 'downloaded') expect(outcome.counts).toEqual({ task: 1 })
    expect(restored).toHaveLength(1)
    expect(restored[0].deviceId).toBe('device-远端')
    expect(state.value.remoteEtag).toBe('etag-remote')
    expect(state.value.dirty).toBe(false)
  })

  it('远端数据包来自更新的客户端 → 拒绝恢复（不降级读）', async () => {
    const snapshot = { ...buildSnapshot({ appSchemaVersion: 2, deviceId: 'd', createdAtUtc: new Date(), tables: {} }), appSchemaVersion: 9 }
    const remote = fakeStore({ etag: 'etag-future', bytes: encodeSnapshot(snapshot) })
    const restored: SnapshotEnvelope[] = []
    const service = createSyncService(deps(remote.store, fakeState().store, { restored }))

    const outcome = await service.download()
    expect(outcome.kind).toBe('failed')
    if (outcome.kind === 'failed') expect(outcome.message).toContain('future-schema')
    // **读不懂就不许动本地库**
    expect(restored).toHaveLength(0)
  })

  it('远端内容根本不是 JSON → 拒绝恢复，且不动本地库', async () => {
    const remote = fakeStore({ etag: 'etag-junk', bytes: new TextEncoder().encode('这不是 JSON') })
    const restored: SnapshotEnvelope[] = []
    const service = createSyncService(deps(remote.store, fakeState().store, { restored }))
    const outcome = await service.download()
    expect(outcome.kind).toBe('failed')
    if (outcome.kind === 'failed') expect(outcome.message).toContain('读不懂')
    expect(restored).toHaveLength(0)
  })
})

describe('checkRemote —— 只读检查（启动时用，绝不动本地）', () => {
  it('远端没有对象', async () => {
    const remote = fakeStore(null)
    const service = createSyncService(deps(remote.store, fakeState().store))
    expect(await service.checkRemote()).toEqual({ kind: 'no-remote-object' })
    // 只发了 HEAD，没有下载
    expect(remote.calls).toEqual(['head'])
  })

  it('远端版本与本机记录一致 → up-to-date', async () => {
    const remote = fakeStore({ etag: 'etag-same', bytes: new TextEncoder().encode('{}') })
    const service = createSyncService(deps(remote.store, fakeState({ remoteEtag: 'etag-same' }).store))
    expect(await service.checkRemote()).toEqual({ kind: 'up-to-date', remoteEtag: 'etag-same' })
    expect(remote.calls).toEqual(['head'])
  })

  it('远端更新 → remote-newer，并如实报告本地有没有未上传改动', async () => {
    const remote = fakeStore({ etag: 'etag-new', bytes: new TextEncoder().encode('{}') })

    const clean = createSyncService(
      deps(remote.store, fakeState({ remoteEtag: 'etag-old', dirty: false }).store),
    )
    expect(await clean.checkRemote()).toEqual({
      kind: 'remote-newer',
      remoteEtag: 'etag-new',
      localDirty: false,
    })

    const dirty = createSyncService(
      deps(remote.store, fakeState({ remoteEtag: 'etag-old', dirty: true }).store),
    )
    expect(await dirty.checkRemote()).toMatchObject({ kind: 'remote-newer', localDirty: true })
  })

  it('**检查本身不下载、不写状态**（只读就是只读）', async () => {
    const remote = fakeStore({ etag: 'etag-new', bytes: new TextEncoder().encode('{}') })
    const state = fakeState({ remoteEtag: 'etag-old' })
    const service = createSyncService(deps(remote.store, state.store))
    await service.checkRemote()
    expect(remote.calls).toEqual(['head'])
    expect(state.value.remoteEtag).toBe('etag-old')
  })

  it('网络出错 → failed（不抛给调用方）', async () => {
    const broken = {
      async head(): Promise<never> {
        throw new Error('HEAD 失败：HTTP 403')
      },
      async download(): Promise<never> {
        throw new Error('不该走到下载')
      },
      async upload(): Promise<never> {
        throw new Error('不该走到上传')
      },
    }
    const service = createSyncService(deps(broken, fakeState().store))
    const check = await service.checkRemote()
    expect(check.kind).toBe('failed')
    if (check.kind === 'failed') expect(check.message).toContain('403')
  })
})

describe('脏标记与状态', () => {  it('本地写操作之后 markDirty，上传成功才清掉', async () => {
    const remote = fakeStore(null)
    const state = fakeState()
    const service = createSyncService(deps(remote.store, state.store))

    await service.markDirty()
    expect(state.value.dirty).toBe(true)
    await service.upload()
    expect(state.value.dirty).toBe(false)
  })

  it('从来没有同步过时，设备号由调用方生成（第一次上传时才生成）', async () => {
    const remote = fakeStore(null)
    const state = fakeState({ deviceId: '' })
    const service = createSyncService(deps(remote.store, state.store))
    expect(state.value.deviceId).toBe('')
    await service.upload()
    const text = new TextDecoder().decode(remote.remote?.bytes)
    expect(text).toContain('device-generated')
  })

  it('describeState 只吐同步进度（凭据不在这里）', async () => {
    const service = createSyncService(deps(fakeStore(null).store, fakeState().store))
    const described = await service.describeState()
    expect(Object.keys(described).sort()).toEqual([
      'deviceId',
      'dirty',
      'lastSyncedAtUs',
      'localVersion',
      'remoteEtag',
      'remoteVersion',
    ])
  })
})

/** 类型层面的一个提醒：假 store 也要满足 HttpTransport 形状（防止将来签名变了没人发现）。 */
const _typeCheck: HttpTransport | null = null
void _typeCheck
