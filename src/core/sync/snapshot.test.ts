import { describe, expect, it } from 'vitest'
import {
  SNAPSHOT_FAILURE_TEXT,
  SNAPSHOT_FORMAT,
  SNAPSHOT_FORMAT_VERSION,
  SYNCED_TABLES,
  buildSnapshot,
  decodeSnapshotBytes,
  encodeSnapshot,
  parseSnapshot,
  snapshotCounts,
  type SnapshotEnvelope,
} from './snapshot'

/** 造一个"上一版的本地库"（3 张表各有行，含 null / 整数 / 文本）。 */
function sampleSnapshot(): SnapshotEnvelope {
  return buildSnapshot({
    appSchemaVersion: 2,
    deviceId: 'device-aaaa',
    createdAtUtc: new Date('2026-10-19T01:00:00Z'),
    tables: {
      task: [
        { id: 'task-1', title: '写周报', due_at_us: 1_792_425_600_000_000, completed_at_us: null },
        { id: 'task-2', title: '还书', due_at_us: null, completed_at_us: null },
      ],
      component: [{ id: 'list-1', type: 'list', version: 1 }],
      setting: [{ key: 'device_id', value: 'device-aaaa', updated_at_us: 1 }],
    },
  })
}

const LOCAL_SCHEMA = { localSchemaVersion: 2 }

describe('buildSnapshot —— 信封形状', () => {
  it('六张同步表都在（没给的补成空数组），未同步表一个都不进去', () => {
    const snapshot = sampleSnapshot()
    expect(Object.keys(snapshot.tables).sort()).toEqual([...SYNCED_TABLES].sort())
    expect(snapshot.tables.area).toEqual([])
    expect(snapshot.tables.event).toEqual([])
    expect(snapshot.tables.workspace).toEqual([])
    // 这两张表**不该出现**（迁移账本 / 本机同步进度）
    expect(snapshot.tables.schema_migration).toBeUndefined()
    expect(snapshot.tables.sync_state).toBeUndefined()
  })

  it('信封里带格式标识、两个版本号、设备号与时间', () => {
    const snapshot = sampleSnapshot()
    expect(snapshot.format).toBe(SNAPSHOT_FORMAT)
    expect(snapshot.formatVersion).toBe(SNAPSHOT_FORMAT_VERSION)
    expect(snapshot.appSchemaVersion).toBe(2)
    expect(snapshot.deviceId).toBe('device-aaaa')
    expect(snapshot.createdAt).toBe('2026-10-19T01:00:00.000Z')
    expect(snapshot.cipher).toEqual({ alg: 'none' })
  })
})

describe('往返：编码 → 解码 → 解析', () => {
  it('内容一模一样（含 null 与整数）', () => {
    const original = sampleSnapshot()
    const bytes = encodeSnapshot(original)
    const parsed = parseSnapshot(decodeSnapshotBytes(bytes), LOCAL_SCHEMA)
    expect(parsed.ok).toBe(true)
    if (!parsed.ok) return
    expect(parsed.snapshot).toEqual(original)
  })

  it('字节是 UTF-8 的 JSON 文本（下载下来能看懂）', () => {
    const text = decodeSnapshotBytes(encodeSnapshot(sampleSnapshot()))
    expect(text.startsWith('{')).toBe(true)
    expect(text).toContain('guibiao.snapshot')
    expect(text).toContain('写周报')
  })

  it('snapshotCounts 数得对', () => {
    expect(snapshotCounts(sampleSnapshot())).toMatchObject({ task: 2, component: 1, setting: 1, area: 0 })
  })
})

describe('parseSnapshot —— 读不懂的都要说清原因', () => {
  const bad = (raw: string, options = LOCAL_SCHEMA) => parseSnapshot(raw, options)

  it('空 / 非法 JSON / 根不是对象', () => {
    expect(bad('  ')).toMatchObject({ ok: false, reason: 'empty' })
    expect(bad('{ 坏')).toMatchObject({ ok: false, reason: 'not-json' })
    expect(bad('[1,2]')).toMatchObject({ ok: false, reason: 'not-object' })
  })

  it('不是圭表数据包', () => {
    expect(bad('{"format":"something.else"}')).toMatchObject({ ok: false, reason: 'wrong-format' })
  })

  it('信封版本比本机新 → 明确说"请先升级客户端"', () => {
    const future = { ...sampleSnapshot(), formatVersion: SNAPSHOT_FORMAT_VERSION + 1 }
    const result = bad(JSON.stringify(future))
    expect(result).toMatchObject({ ok: false, reason: 'future-format' })
    expect(SNAPSHOT_FAILURE_TEXT['future-format']).toContain('升级客户端')
  })

  it('表结构版本比本机新 → 不支持降级读取', () => {
    const future = { ...sampleSnapshot(), appSchemaVersion: 99 }
    const result = bad(JSON.stringify(future))
    expect(result).toMatchObject({ ok: false, reason: 'future-schema' })
    expect(SNAPSHOT_FAILURE_TEXT['future-schema']).toContain('不支持降级读取')
  })

  it('缺版本号 / 缺设备号 / 缺表内容', () => {
    const base = sampleSnapshot()
    expect(bad(JSON.stringify({ ...base, appSchemaVersion: undefined }))).toMatchObject({
      ok: false,
      reason: 'missing-schema',
    })
    expect(bad(JSON.stringify({ ...base, deviceId: '' }))).toMatchObject({
      ok: false,
      reason: 'missing-device',
    })
    expect(bad(JSON.stringify({ ...base, tables: undefined }))).toMatchObject({
      ok: false,
      reason: 'missing-tables',
    })
  })

  it('表的形状不对 / 行不是对象 / 单元格是怪东西', () => {
    const base = sampleSnapshot()
    expect(bad(JSON.stringify({ ...base, tables: { task: '不是数组' } }))).toMatchObject({
      ok: false,
      reason: 'bad-tables',
    })
    expect(bad(JSON.stringify({ ...base, tables: { task: ['不是对象'] } }))).toMatchObject({
      ok: false,
      reason: 'bad-row',
    })
    expect(bad(JSON.stringify({ ...base, tables: { task: [{ id: { 嵌套: 1 } }] } }))).toMatchObject({
      ok: false,
      reason: 'bad-row',
    })
  })

  it('**包里有本机不认识的表**也要挡住（比如别人把 sync_state 塞进来了）', () => {
    const base = sampleSnapshot()
    for (const table of ['sync_state', 'schema_migration', '随便一张表']) {
      const result = bad(JSON.stringify({ ...base, tables: { [table]: [] } }))
      expect(result, table).toMatchObject({ ok: false, reason: 'unknown-table' })
    }
  })

  it('加密过的包（这个版本还不会解密）', () => {
    const base = sampleSnapshot()
    const result = bad(JSON.stringify({ ...base, cipher: { alg: 'aes-gcm' } }))
    expect(result).toMatchObject({ ok: false, reason: 'unsupported-cipher' })
  })

  it('每种失败原因都有人话', () => {
    for (const text of Object.values(SNAPSHOT_FAILURE_TEXT)) {
      expect(text.length).toBeGreaterThan(0)
    }
  })
})
