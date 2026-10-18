import { describe, expect, it } from 'vitest'
import {
  ObjectStoreError,
  assertTransportSecurity,
  createS3Client,
  normalizeEtag,
  type HttpTransport,
} from './s3-client'

/**
 * 单测：**不联网**。用一个假的 transport 记录"客户端到底发了什么"，
 * 再喂给它各种响应码，看判断对不对（412/409/404 的语义是这里最容易写错的地方）。
 */

const CONFIG = {
  endpoint: 'https://guibiao.example.com',
  bucket: 'guibiao',
  objectKey: 'guibiao-blob',
  credentials: { accessKeyId: 'AKIDEXAMPLE', secretAccessKey: 'secret' },
  region: 'us-east-1',
}

type Sent = Parameters<HttpTransport>[0]

/** 造一个"记录请求 + 固定响应"的假传输。 */
function fakeTransport(response: {
  status: number
  headers?: Record<string, string>
  body?: string
}): { transport: HttpTransport; sent: Sent[] } {
  const sent: Sent[] = []
  const transport: HttpTransport = async (request) => {
    sent.push(request)
    return {
      status: response.status,
      headers: response.headers ?? {},
      bytes: new TextEncoder().encode(response.body ?? ''),
    }
  }
  return { transport, sent }
}

describe('assertTransportSecurity —— 明文 HTTP 只许本机', () => {
  it('非本机的 http 直接拒绝（AK/SK 会明文上路）', () => {
    expect(() => assertTransportSecurity('http://guibiao.example.com')).toThrow(ObjectStoreError)
  })

  it('https 一律放行，本机 http 也放行（本机 MinIO 调试要用）', () => {
    expect(() => assertTransportSecurity('https://guibiao.example.com')).not.toThrow()
    expect(() => assertTransportSecurity('http://127.0.0.1:9010')).not.toThrow()
    expect(() => assertTransportSecurity('http://localhost:9010')).not.toThrow()
  })
})

describe('normalizeEtag —— 条件写要原样回传', () => {
  it('去掉外层引号', () => {
    expect(normalizeEtag('"abc123"')).toBe('abc123')
    expect(normalizeEtag('abc123')).toBe('abc123')
    expect(normalizeEtag(null)).toBeNull()
  })
})

describe('HEAD / GET', () => {
  it('404 表示"还没有对象"，不是错误', async () => {
    const { transport } = fakeTransport({ status: 404 })
    const client = createS3Client(CONFIG, transport)
    expect(await client.head()).toBeNull()
    expect(await client.download()).toBeNull()
  })

  it('200 时带回 etag（去引号）与长度，并真的取了内容', async () => {
    const { transport } = fakeTransport({
      status: 200,
      headers: { etag: '"e1"', 'content-length': '42' },
      body: '{"format":"guibiao.snapshot"}',
    })
    const client = createS3Client(CONFIG, transport)
    expect(await client.head()).toEqual({ etag: 'e1', size: 42 })
    const payload = await client.download()
    expect(payload?.etag).toBe('e1')
    expect(new TextDecoder().decode(payload?.bytes)).toContain('guibiao.snapshot')
  })

  it('403 的人话提示里要提到 Host 被改写这种真凶', async () => {
    const { transport } = fakeTransport({ status: 403, body: 'SignatureDoesNotMatch' })
    const client = createS3Client(CONFIG, transport)
    await expect(client.head()).rejects.toThrow(/反代把 Host 改写了/)
  })
})

describe('PUT 条件写 —— 状态码语义', () => {
  it('2xx：成功并带回新 ETag', async () => {
    const { transport } = fakeTransport({ status: 200, headers: { etag: '"new"' } })
    const client = createS3Client(CONFIG, transport)
    expect(await client.upload(new TextEncoder().encode('{}'))).toEqual({
      status: 'ok',
      etag: 'new',
    })
  })

  it('412 与 409 都算**冲突**（MinIO 实回 412，规格里写 409）', async () => {
    for (const status of [412, 409]) {
      const { transport } = fakeTransport({ status })
      const client = createS3Client(CONFIG, transport)
      const result = await client.upload(new TextEncoder().encode('{}'), { ifMatch: 'stale' })
      expect(result.status).toBe('conflict')
      if (result.status === 'conflict') expect(result.message).toContain('412/409')
    }
  })

  it('404 也按冲突处理（有的实现会这么回，绝不能盲写）', async () => {
    const { transport } = fakeTransport({ status: 404 })
    const client = createS3Client(CONFIG, transport)
    const result = await client.upload(new TextEncoder().encode('{}'), { ifMatch: 'x' })
    expect(result.status).toBe('conflict')
  })

  it('其它状态码算失败，并把响应体带上（好查）', async () => {
    const { transport } = fakeTransport({ status: 500, body: 'InternalError' })
    const client = createS3Client(CONFIG, transport)
    const result = await client.upload(new TextEncoder().encode('{}'))
    expect(result.status).toBe('failed')
    if (result.status === 'failed') expect(result.message).toContain('InternalError')
  })

  it('签名头齐全；带 If-Match 时才多签 if-match', async () => {
    const first = fakeTransport({ status: 200 })
    await createS3Client(CONFIG, first.transport).upload(new TextEncoder().encode('{}'))
    expect(Object.keys(first.sent[0].headers).sort()).toEqual([
      'authorization',
      'content-type',
      'x-amz-content-sha256',
      'x-amz-date',
    ])

    const second = fakeTransport({ status: 200 })
    await createS3Client(CONFIG, second.transport).upload(new TextEncoder().encode('{}'), {
      ifMatch: 'e1',
    })
    expect(second.sent[0].headers['if-match']).toBe('e1')
    // 多一个头 → 签名里的 SignedHeaders 也要多一个（否则服务端算不出同一个签名）
    expect(second.sent[0].headers.authorization).toContain('if-match')
  })

  it('PUT 的 body 会进 payloadHash（同一个对象两次上传，body 不同则签名不同）', async () => {
    const one = fakeTransport({ status: 200 })
    await createS3Client(CONFIG, one.transport).upload(new TextEncoder().encode('a'))
    const two = fakeTransport({ status: 200 })
    await createS3Client(CONFIG, two.transport).upload(new TextEncoder().encode('b'))
    expect(one.sent[0].headers['x-amz-content-sha256']).not.toBe(
      two.sent[0].headers['x-amz-content-sha256'],
    )
  })

  it('URL 拼成 endpoint/桶/对象键；端口保留在 Host 里（签名要一致）', async () => {
    const withPort = fakeTransport({ status: 200 })
    await createS3Client({ ...CONFIG, endpoint: 'https://example.com:9010' }, withPort.transport).head()
    expect(withPort.sent[0].url).toBe('https://example.com:9010/guibiao/guibiao-blob')
    expect(withPort.sent[0].headers.authorization).toContain('Credential=AKIDEXAMPLE/')
  })
})

describe('DELETE', () => {
  it('2xx 就算成功（删一个本来不存在的对象也是 204）', async () => {
    const ok = fakeTransport({ status: 204 })
    await expect(createS3Client(CONFIG, ok.transport).remove()).resolves.toBeUndefined()

    const bad = fakeTransport({ status: 403 })
    await expect(createS3Client(CONFIG, bad.transport).remove()).rejects.toThrow(ObjectStoreError)
  })
})
