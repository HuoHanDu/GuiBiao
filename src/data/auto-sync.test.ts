import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_DEBOUNCE_MS, createAutoSync, describeAutoSync } from './auto-sync'
import type { AutoSyncStatus } from './auto-sync'
import type { SyncService, SyncState } from '../core/sync/sync-service'

/**
 * 自动同步调度器的单测：**不联网**。
 * 用假定时器把"防抖"和"并发合并"这两件事钉住——它们最容易写错，
 * 而且错了的后果是"同步风暴"或"改动没传上去"。
 */

type FakeService = Pick<SyncService, 'upload' | 'describeState' | 'checkRemote'>

/** 一份完整的同步进度（假服务用；只关心 dirty）。 */
function fakeState(dirty = true): SyncState {
  return {
    deviceId: 'device-test',
    remoteEtag: null,
    remoteVersion: 0,
    localVersion: 0,
    dirty,
    lastSyncedAtUs: null,
  }
}

function fakeService(overrides: Partial<FakeService> = {}): FakeService {
  return {
    upload: async () => ({ kind: 'uploaded', remoteEtag: 'etag-1', bytes: 42 }),
    describeState: async () => fakeState(true),
    checkRemote: async () => ({ kind: 'no-remote-object' }),
    ...overrides,
  }
}

/** 等所有微任务跑完（假定时器下要手动推进）。 */
async function flush(): Promise<void> {
  await Promise.resolve()
  await Promise.resolve()
  await Promise.resolve()
}

const statuses: AutoSyncStatus[] = []

function build(service: FakeService | (() => Promise<FakeService>)) {
  statuses.length = 0
  return createAutoSync(
    {
      service: typeof service === 'function' ? service : async () => service,
    },
    (status) => statuses.push(status),
  )
}

beforeEach(() => {
  vi.useFakeTimers()
})

afterEach(() => {
  vi.useRealTimers()
})

describe('防抖：连写多下只传一次', () => {
  it('schedule 三次 → 防抖结束后只上传一次', async () => {
    let uploads = 0
    const service = fakeService({
      upload: async () => {
        uploads += 1
        return { kind: 'uploaded', remoteEtag: 'etag-1', bytes: 10 }
      },
    })
    const auto = build(service)

    auto.schedule()
    vi.advanceTimersByTime(1000)
    auto.schedule()
    vi.advanceTimersByTime(1000)
    auto.schedule()

    expect(uploads).toBe(0) // 还在防抖窗口里
    vi.advanceTimersByTime(DEFAULT_DEBOUNCE_MS)
    await flush()

    expect(uploads).toBe(1)
    expect(auto.status()).toEqual({ kind: 'uploaded', bytes: 10, etag: 'etag-1' })
  })

  it('状态会依次经过 pending → uploading → uploaded（状态条靠它说话）', async () => {
    const auto = build(fakeService())
    auto.schedule()
    expect(auto.status().kind).toBe('pending')

    vi.advanceTimersByTime(DEFAULT_DEBOUNCE_MS)
    await flush()
    expect(statuses.map((status) => status.kind)).toContain('uploading')
    expect(auto.status().kind).toBe('uploaded')
  })
})

describe('不该上传的时候绝不上传', () => {
  it('本地不脏 → 一次都不传', async () => {
    let uploads = 0
    const auto = build(
      fakeService({
        describeState: async () => fakeState(false),
        upload: async () => {
          uploads += 1
          return { kind: 'uploaded', remoteEtag: 'x', bytes: 1 }
        },
      }),
    )
    auto.schedule()
    vi.advanceTimersByTime(DEFAULT_DEBOUNCE_MS)
    await flush()
    expect(uploads).toBe(0)
    expect(auto.status().kind).toBe('idle')
  })

  it('没有凭据/连不上 → disabled，而且**不自动重试**', async () => {
    let attempts = 0
    const auto = build(async () => {
      attempts += 1
      throw new Error('还没有同步凭据')
    })

    auto.schedule()
    vi.advanceTimersByTime(DEFAULT_DEBOUNCE_MS)
    await flush()
    expect(attempts).toBe(1)
    expect(auto.status().kind).toBe('disabled')

    // 时间再过去也不会自己重试（只在下次改动时才试）
    vi.advanceTimersByTime(DEFAULT_DEBOUNCE_MS * 5)
    await flush()
    expect(attempts).toBe(1)
  })

  it('远端也被改过（diverged）→ 停手，不重试', async () => {
    let uploads = 0
    const auto = build(
      fakeService({
        upload: async () => {
          uploads += 1
          return { kind: 'diverged', message: '条件写被服务端拒绝', remoteEtag: 'etag-2' }
        },
      }),
    )
    auto.schedule()
    vi.advanceTimersByTime(DEFAULT_DEBOUNCE_MS)
    await flush()
    expect(uploads).toBe(1)
    expect(auto.status()).toMatchObject({ kind: 'diverged' })

    vi.advanceTimersByTime(DEFAULT_DEBOUNCE_MS * 5)
    await flush()
    expect(uploads).toBe(1)
  })

  it('上传失败 → failed（把原因留着给人看）', async () => {
    const auto = build(
      fakeService({ upload: async () => ({ kind: 'failed', message: 'HTTP 500' }) }),
    )
    auto.schedule()
    vi.advanceTimersByTime(DEFAULT_DEBOUNCE_MS)
    await flush()
    expect(auto.status()).toEqual({ kind: 'failed', message: 'HTTP 500' })
  })
})

describe('并发：上传途中又有改动 → 合并成一次', () => {
  it('running 期间的 schedule 不会并发上传，结束后补跑一次', async () => {
    let uploads = 0
    // 用一个对象装回调（TS 对"只在闭包里赋值"的变量会窄化成 never）
    const gate: { release: (() => void) | null } = { release: null }
    const service = fakeService({
      upload: async () => {
        uploads += 1
        if (uploads === 1) {
          // 第一次上传卡住，模拟网络慢
          await new Promise<void>((resolve) => {
            gate.release = resolve
          })
        }
        return { kind: 'uploaded', remoteEtag: `etag-${uploads}`, bytes: uploads }
      },
    })
    const auto = build(async () => service)

    auto.schedule()
    vi.advanceTimersByTime(DEFAULT_DEBOUNCE_MS)
    await flush()
    expect(uploads).toBe(1)

    // 上传还没回来时又写了一下
    auto.schedule()
    vi.advanceTimersByTime(DEFAULT_DEBOUNCE_MS)
    await flush()
    expect(uploads).toBe(1) // 没有并发

    gate.release?.()
    await flush()
    // 补跑是**重新走一次防抖**（那次改动发生在上传途中），所以要再推进一次定时器
    vi.advanceTimersByTime(DEFAULT_DEBOUNCE_MS)
    await flush()
    await flush()
    expect(uploads).toBe(2) // 补跑了一次
  })
})

describe('启动检查：只读', () => {
  it('远端有更新 → remote-newer（带上"本地脏不脏"）', async () => {
    const auto = build(
      fakeService({
        checkRemote: async () => ({ kind: 'remote-newer', remoteEtag: 'etag-9', localDirty: false }),
      }),
    )
    const result = await auto.checkOnStart()
    expect(result).toEqual({ kind: 'remote-newer', remoteEtag: 'etag-9', localDirty: false })
    expect(auto.status().kind).toBe('remote-newer')
  })

  it('一致 → up-to-date；没有对象 → idle；出错 → failed', async () => {
    expect(
      (await build(fakeService({ checkRemote: async () => ({ kind: 'up-to-date', remoteEtag: 'e' }) })).checkOnStart()).kind,
    ).toBe('up-to-date')
    expect((await build(fakeService()).checkOnStart()).kind).toBe('idle')
    expect(
      (
        await build(
          fakeService({ checkRemote: async () => ({ kind: 'failed', message: 'HTTP 403' }) }),
        ).checkOnStart()
      ).kind,
    ).toBe('failed')
  })

  it('**启动检查不触发任何上传或下载**', async () => {
    let uploads = 0
    const auto = build(
      fakeService({
        upload: async () => {
          uploads += 1
          return { kind: 'uploaded', remoteEtag: 'x', bytes: 1 }
        },
      }),
    )
    await auto.checkOnStart()
    vi.advanceTimersByTime(DEFAULT_DEBOUNCE_MS * 3)
    await flush()
    expect(uploads).toBe(0)
  })
})

describe('dispose 之后不再动', () => {
  it('dispose 后 schedule 不再触发上传', async () => {
    let uploads = 0
    const auto = build(
      fakeService({
        upload: async () => {
          uploads += 1
          return { kind: 'uploaded', remoteEtag: 'x', bytes: 1 }
        },
      }),
    )
    auto.schedule()
    auto.dispose()
    vi.advanceTimersByTime(DEFAULT_DEBOUNCE_MS * 2)
    await flush()
    expect(uploads).toBe(0)
  })
})

describe('人话描述', () => {
  it('每种状态都有一句话（状态条不许出现空白）', () => {
    const all: AutoSyncStatus[] = [
      { kind: 'idle' },
      { kind: 'pending' },
      { kind: 'uploading' },
      { kind: 'uploaded', bytes: 10, etag: 'e' },
      { kind: 'up-to-date', remoteEtag: 'e' },
      { kind: 'remote-newer', remoteEtag: 'e', localDirty: true },
      { kind: 'remote-newer', remoteEtag: 'e', localDirty: false },
      { kind: 'diverged', message: 'x' },
      { kind: 'disabled', message: 'x' },
      { kind: 'failed', message: 'x' },
    ]
    for (const status of all) expect(describeAutoSync(status).length).toBeGreaterThan(0)
  })
})
