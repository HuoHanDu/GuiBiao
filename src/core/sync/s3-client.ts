/**
 * S3 兼容对象存储客户端：**只做四件事**（HEAD / GET / PUT with If-Match / DELETE）。
 *
 * 这是旧 Flutter 实现的移植（`docs/legacy/reference-code/sync/s3_object_store.dart`），
 * 协议不变（ADR-0002）：整库快照 ＋ 对象存储 ＋ **ETag 条件写**。
 *
 * 两个刻意的设计：
 *   1. **HTTP 收发靠注入**（`fetchImpl`）。`src/core` 不许 import Tauri，
 *      所以这一层只负责"拼请求 + 判结果"，谁来发由调用方给
 *      （Node 里给全局 fetch 就能跑真机联调；App 里给 Tauri 的 fetch 就没有 CORS 问题）。
 *   2. **每个请求一个独立连接**（`keepalive` 关掉）：旧项目实测——真实 MinIO 在 412 拒绝时
 *      不会读完请求体就关连接，而连接池会把它还回去复用，导致**下一个请求**
 *      报 `Connection closed before full header was received`。同步一天只发几个请求，不值得复用。
 */

import {
  EMPTY_PAYLOAD_HASH,
  hexSha256,
  signRequest,
  type AwsCredentials,
} from './sigv4'

export type ObjectStoreConfig = {
  /** 例如 `https://guibiao.huohandu.cn`（**不带桶名**） */
  endpoint: string
  bucket: string
  /** 对象键，例如 `guibiao-blob` */
  objectKey: string
  credentials: AwsCredentials
  /** MinIO 不校验 region，但客户端必须前后一致 */
  region: string
}

export type RemoteHead = { etag: string | null; size: number }
export type RemotePayload = { bytes: Uint8Array; etag: string | null }

export type UploadResult =
  | { status: 'ok'; etag: string | null }
  | { status: 'conflict'; message: string }
  | { status: 'failed'; message: string }

/** 传输实现：只要能发 HTTP。返回状态码、头（小写键）与响应体字节。 */
export type HttpTransport = (request: {
  method: string
  url: string
  headers: Record<string, string>
  body?: Uint8Array
}) => Promise<{ status: number; headers: Record<string, string>; bytes: Uint8Array }>

export class ObjectStoreError extends Error {
  readonly statusCode: number | null
  constructor(message: string, statusCode: number | null = null) {
    super(message)
    this.name = 'ObjectStoreError'
    this.statusCode = statusCode
  }
}

/** 明文 HTTP 只允许本机（AK/SK 与数据包都会明文上路）。 */
export function assertTransportSecurity(endpoint: string): void {
  const url = new URL(endpoint)
  const isLoopback =
    url.hostname === 'localhost' || url.hostname === '127.0.0.1' || url.hostname === '::1'
  if (url.protocol !== 'https:' && !isLoopback) {
    throw new ObjectStoreError(
      `拒绝用明文 HTTP 访问非本机的对象存储（${url.protocol}//${url.host}）：` +
        'AK/SK 与数据包都会明文上路。请用 HTTPS。',
    )
  }
}

/** ETag 可能带引号；条件写要**原样回传**，所以只去掉外层引号。 */
export function normalizeEtag(raw: string | null | undefined): string | null {
  if (raw === null || raw === undefined) return null
  return raw.replace(/"/g, '')
}

function brief(text: string): string {
  return text.length > 200 ? `${text.slice(0, 200)}…` : text
}

function decode(bytes: Uint8Array): string {
  return new TextDecoder().decode(bytes)
}

export type S3Client = {
  head: () => Promise<RemoteHead | null>
  download: () => Promise<RemotePayload | null>
  upload: (bytes: Uint8Array, options?: { ifMatch?: string }) => Promise<UploadResult>
  remove: () => Promise<void>
}

/** 造一个客户端。`transport` 决定 HTTP 谁来发（Node 的 fetch / Tauri 的 fetch / 测试替身）。 */
export function createS3Client(
  config: ObjectStoreConfig,
  transport: HttpTransport,
  options: { nowUtc?: () => Date } = {},
): S3Client {
  assertTransportSecurity(config.endpoint)

  const url = new URL(config.endpoint)
  const path = `/${config.bucket}/${config.objectKey}`
  const host = url.port === '' ? url.hostname : `${url.hostname}:${url.port}`
  const requestUrl = `${config.endpoint.replace(/\/$/, '')}${path}`
  const nowUtc = options.nowUtc ?? (() => new Date())

  /** 签名并给出要发的头（**不擅自增减头**：多一个头就多一个签名项）。 */
  function signedHeaders(
    method: string,
    payload: Uint8Array,
    extra: Record<string, string> = {},
  ): Record<string, string> {
    const payloadHash = hexSha256(payload)
    const signed = signRequest({
      method,
      host,
      path,
      credentials: config.credentials,
      region: config.region,
      service: 's3',
      nowUtc: nowUtc(),
      headers: { 'x-amz-content-sha256': payloadHash, ...extra },
      payload,
    })
    return {
      authorization: signed.authorization,
      'x-amz-date': signed.amzDate,
      'x-amz-content-sha256': payloadHash,
      ...extra,
    }
  }

  function throwIfNotSuccess(
    response: { status: number; bytes: Uint8Array },
    what: string,
  ): void {
    if (response.status >= 200 && response.status < 300) return
    const hint =
      response.status === 403
        ? '（403：AK/SK 不对、桶名不对，或反代把 Host 改写了——SigV4 签名包含 Host）'
        : ''
    throw new ObjectStoreError(
      `${what} 失败：HTTP ${response.status} ${hint} ${brief(decode(response.bytes))}`,
      response.status,
    )
  }

  return {
    async head() {
      const response = await transport({
        method: 'HEAD',
        url: requestUrl,
        headers: signedHeaders('HEAD', new Uint8Array(0)),
      })
      if (response.status === 404) return null
      throwIfNotSuccess(response, 'HEAD')
      const size = Number(response.headers['content-length'] ?? '0')
      return {
        etag: normalizeEtag(response.headers['etag']),
        size: Number.isFinite(size) ? size : 0,
      }
    },

    async download() {
      const response = await transport({
        method: 'GET',
        url: requestUrl,
        headers: signedHeaders('GET', new Uint8Array(0)),
      })
      if (response.status === 404) return null
      throwIfNotSuccess(response, 'GET')
      return { bytes: response.bytes, etag: normalizeEtag(response.headers['etag']) }
    },

    async upload(bytes, uploadOptions = {}) {
      const ifMatch = uploadOptions.ifMatch
      const extra: Record<string, string> = {
        'content-type': 'application/json; charset=utf-8',
        ...(ifMatch !== undefined && ifMatch !== '' ? { 'if-match': ifMatch } : {}),
      }
      const response = await transport({
        method: 'PUT',
        url: requestUrl,
        headers: signedHeaders('PUT', bytes, extra),
        body: bytes,
      })

      if (response.status >= 200 && response.status < 300) {
        return { status: 'ok', etag: normalizeEtag(response.headers['etag']) }
      }
      if (response.status === 409 || response.status === 412) {
        // 412 是 MinIO/S3 的"先决条件失败"（规格里写 409 是笔误，见旧项目 open-questions E-1）
        return { status: 'conflict', message: '远端版本已变化（412/409），本次未覆盖' }
      }
      if (response.status === 404) {
        // 个别实现对"对象不存在却带 If-Match"回 404，同样按冲突处理（不能盲写）
        return { status: 'conflict', message: '条件写目标不存在（404）；为避免盲写，按冲突处理' }
      }
      return {
        status: 'failed',
        message: `PUT 失败：HTTP ${response.status} ${brief(decode(response.bytes))}`,
      }
    },

    async remove() {
      const response = await transport({
        method: 'DELETE',
        url: requestUrl,
        headers: signedHeaders('DELETE', new Uint8Array(0)),
      })
      // 删一个本来就不在的对象，S3 也回 204
      throwIfNotSuccess(response, 'DELETE')
    },
  }
}

/**
 * 用 Node 的全局 `fetch` 做传输（**开发期真机联调用**；App 里给 Tauri 的 fetch）。
 * 注意 `keepalive: false`：见文件开头"每个请求一个独立连接"的说明。
 */
export function nodeFetchTransport(): HttpTransport {
  return async (request) => {
    const response = await fetch(request.url, {
      method: request.method,
      headers: request.headers,
      // TS 6 的 `Uint8Array<ArrayBufferLike>` 与 DOM 的 `BufferSource` 对不上，
      // 但运行时（undici / WebView）都接受 Uint8Array 当 body，所以这里只做一次显式断言。
      ...(request.body !== undefined ? { body: request.body as unknown as BodyInit } : {}),
      keepalive: false,
      redirect: 'manual',
    })
    const buffer = new Uint8Array(await response.arrayBuffer())
    const headers: Record<string, string> = {}
    response.headers.forEach((value, key) => {
      headers[key.toLowerCase()] = value
    })
    return { status: response.status, headers, bytes: buffer }
  }
}

/** 空 body 的哈希（测试与调试用得到）。 */
export { EMPTY_PAYLOAD_HASH }
