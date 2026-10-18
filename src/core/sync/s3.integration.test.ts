import { existsSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { createS3Client, nodeFetchTransport } from './s3-client'
import {
  buildSnapshot,
  decodeSnapshotBytes,
  encodeSnapshot,
  parseSnapshot,
  type SnapshotEnvelope,
} from './snapshot'

/**
 * **真机联调**（默认跳过，要显式打开）：
 *
 * ```powershell
 * $env:GB_S3_IT='1'; pnpm vitest run src/core/sync/s3.integration.test.ts
 * ```
 *
 * 两个前提：
 *   1. 仓库根有 `.sync-credentials.json`（**已 gitignore**，含端点/桶/AK/SK）；
 *   2. 网络能到端点。
 *
 * 它验的是**单测验不了的那一半**：真实 MinIO 收不收我们手写的签名、
 * 条件写（If-Match）在真实服务端是什么行为——旧项目就是在这里被 412 教训过。
 */

const CREDENTIALS_PATH = new URL('../../../.sync-credentials.json', import.meta.url)
const enabled = process.env.GB_S3_IT === '1' && existsSync(CREDENTIALS_PATH)

type LocalCredentials = {
  endpoint: string
  bucket: string
  region: string
  accessKeyId: string
  secretAccessKey: string
}

function loadCredentials(): LocalCredentials {
  return JSON.parse(readFileSync(CREDENTIALS_PATH, 'utf8')) as LocalCredentials
}

describe.skipIf(!enabled)('真机联调：S3 条件写（要 GB_S3_IT=1）', () => {
  /** 每次跑用不同的键，免得第二次跑在"对象应当不存在"上误报。 */
  const objectKey = `guibiao-smoke-${Date.now()}`

  it('六步：HEAD 空 → PUT → HEAD 拿 ETag → 条件写 → 过期条件写必冲突 → GET 一致', async () => {
    const credentials = loadCredentials()
    const client = createS3Client(
      {
        endpoint: credentials.endpoint,
        bucket: credentials.bucket,
        objectKey,
        credentials: {
          accessKeyId: credentials.accessKeyId,
          secretAccessKey: credentials.secretAccessKey,
        },
        region: credentials.region,
      },
      nodeFetchTransport(),
    )

    // 1. 对象还不存在
    const before = await client.head()
    expect(before, '1. 首次 HEAD 应当是 null（对象还不存在）').toBeNull()

    // 2. 首次上传（不带 If-Match）——**传的是真的数据包**（快照编解码也一起过一遍）
    const first = encodeSnapshot(
      buildSnapshot({
        appSchemaVersion: 2,
        deviceId: 'device-联调',
        createdAtUtc: new Date('2026-10-19T01:00:00Z'),
        tables: {
          task: [
            { id: 'task-it-1', title: '联调用的待办', due_at_us: 1_792_857_600_000_000 },
            { id: 'task-it-2', title: '没有截止日的', due_at_us: null },
          ],
          component: [{ id: 'list-it', type: 'list', version: 1 }],
        },
      }),
    )
    const put1 = await client.upload(first)
    if (put1.status !== 'ok') {
      throw new Error(`2. 首次 PUT 应当成功（SigV4 被服务端接受），实际：${JSON.stringify(put1)}`)
    }
    expect(put1.etag, '2. 首次 PUT 应当返回 ETag').not.toBeNull()

    // 3. HEAD 拿到同一个 ETag
    const head1 = await client.head()
    expect(head1?.etag, '3. HEAD 的 ETag 应当与 PUT 返回的一致').toBe(put1.etag)

    // 4. 带**正确** If-Match 的条件写（换成"第二版"数据包：多了一条待办）
    const secondSnapshot: SnapshotEnvelope = buildSnapshot({
      appSchemaVersion: 2,
      deviceId: 'device-联调',
      createdAtUtc: new Date('2026-10-19T01:05:00Z'),
      tables: {
        task: [
          { id: 'task-it-1', title: '联调用的待办', due_at_us: 1_792_857_600_000_000 },
          { id: 'task-it-2', title: '没有截止日的', due_at_us: null },
          { id: 'task-it-3', title: '第二版新增的', due_at_us: null },
        ],
      },
    })
    const second = encodeSnapshot(secondSnapshot)
    const put2 = await client.upload(second, { ifMatch: head1?.etag ?? '' })
    if (put2.status !== 'ok') {
      throw new Error(`4. 带正确 If-Match 的 PUT 应当成功（条件写生效），实际：${JSON.stringify(put2)}`)
    }
    expect(put2.etag, '4. 新版本应当有新 ETag').not.toBe(put1.etag)

    // 5. 带**过期** If-Match → 必须冲突，且内容不被覆盖
    const stale = await client.upload(new TextEncoder().encode('{"n":3}'), {
      ifMatch: head1?.etag ?? 'stale',
    })
    expect(
      stale.status,
      '5. 带过期 If-Match 必须冲突（真实 MinIO 回 412；若这里不是 conflict，说明服务端没实现条件写）',
    ).toBe('conflict')

    // 6. GET：**把下载回来的字节解析成数据包**，看是不是第 4 步写进去的那份
    //    （这一步还有个隐藏作用：它紧跟在第 5 步的 412 之后——
    //      旧项目教训里"412 会让连接失效"就是在这里被发现的，能过说明后续请求没被带坏）
    const payload = await client.download()
    expect(payload, '6. GET 应当拿到对象').not.toBeNull()
    expect(Array.from(payload?.bytes ?? []), '6. 字节应当与第 4 步写入的一致').toEqual(
      Array.from(second),
    )

    const parsed = parseSnapshot(decodeSnapshotBytes(payload?.bytes ?? new Uint8Array(0)), {
      localSchemaVersion: 2,
    })
    expect(parsed.ok, `6. 下载回来的字节应当能解析成数据包：${parsed.ok ? '' : parsed.reason}`).toBe(
      true,
    )
    if (parsed.ok) {
      expect(parsed.snapshot.deviceId).toBe('device-联调')
      expect(parsed.snapshot.tables.task).toHaveLength(3)
      expect(parsed.snapshot.tables.task?.map((row) => row.id)).toEqual([
        'task-it-1',
        'task-it-2',
        'task-it-3',
      ])
    }

    // 收尾：删掉这次联调留下的对象。
    // **尽力而为**：服务端的专用账号默认**没有 DeleteObject 权限**（实测回 403 AccessDenied），
    // 这其实是对的——同步协议只需要 HEAD/GET/PUT，删对象不该是客户端的能力。
    // 所以这里删不掉不算失败，只提示一句；对象由管理员在服务器上用 mc 清。
    try {
      await client.remove()
      expect(await client.head(), '收尾：删掉之后 HEAD 应当为空').toBeNull()
    } catch (error) {
      console.warn(
        `（提示）对象 ${objectKey} 没能删掉：${error instanceof Error ? error.message.split('\n')[0] : error}\n` +
          '      原因多半是专用账号没有 DeleteObject 权限。对象留在桶里，需要时用 mc 清。',
      )
    }
  }, 60_000)
})
