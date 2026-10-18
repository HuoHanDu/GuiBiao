/**
 * AWS Signature Version 4 —— S3 条件写所需的最小实现（**纯 TypeScript**，可纯单测）。
 *
 * 这是**旧 Flutter 实现的移植**（`docs/legacy/reference-code/sync/sigv4.dart`），不是重新设计：
 * 协议没变——整库快照 ＋ 对象存储 ＋ ETag 条件写（ADR-0002）。
 *
 * 为什么自己写而不是引包：我们只需要三个动作（HEAD / GET / PUT）与一个必须能设置的头
 * （`If-Match`）。现成的 S3 包要么太重、要么不暴露条件头。
 * 正确性靠 **AWS 官方签名测试向量**（`get-vanilla` / `get-unreserved` /
 * `get-vanilla-query-order-key-case`）钉住，原值见 `sigv4.test.ts` 里的出处。
 */

import { concatBytes, hmacSha256, sha256, toHex, toUtf8 } from './sha256'

/** 算法标识（SigV4 固定值）。 */
export const SIGV4_ALGORITHM = 'AWS4-HMAC-SHA256'

/** 空请求体的 SHA256（HEAD/GET 恒定值）。 */
export const EMPTY_PAYLOAD_HASH = toHex(sha256(new Uint8Array(0)))

export type AwsCredentials = {
  accessKeyId: string
  secretAccessKey: string
}

export type SigV4Result = {
  /** 完整 `Authorization` 头 */
  authorization: string
  /** `yyyyMMdd'T'HHmmss'Z'`（UTC） */
  amzDate: string
  /** 请求体的 SHA256 十六进制（S3 要求放进 `x-amz-content-sha256`） */
  payloadHash: string
  /** 被签名的头名（小写、`;` 连接、已排序） */
  signedHeaders: string
}

/** 十六进制 SHA256（签名里到处要用）。 */
export function hexSha256(bytes: Uint8Array): string {
  return toHex(sha256(bytes))
}

/**
 * AWS 的 URI 编码：仅 unreserved（`A-Za-z0-9-_.~`）不编码，其余 `%XX` 大写；
 * 空格是 `%20`（不是 `+`）。**注意这是按字节编码**，所以中文会变成多段 `%XX`。
 */
export function awsUriEncode(value: string): string {
  let out = ''
  for (const byte of toUtf8(value)) {
    const isUnreserved =
      (byte >= 0x41 && byte <= 0x5a) || // A-Z
      (byte >= 0x61 && byte <= 0x7a) || // a-z
      (byte >= 0x30 && byte <= 0x39) || // 0-9
      byte === 0x2d || // -
      byte === 0x5f || // _
      byte === 0x2e || // .
      byte === 0x7e // ~
    out += isUnreserved ? String.fromCharCode(byte) : `%${byte.toString(16).toUpperCase().padStart(2, '0')}`
  }
  return out
}

/** 规范化路径：**逐段**编码后拼回（`/` 保留为分隔符，S3 不做二次编码）。 */
export function canonicalUriPath(path: string): string {
  if (path === '') return '/'
  return path.split('/').map(awsUriEncode).join('/')
}

/** 规范化查询串：按 key 排序（同名再按 value），并编码。 */
export function canonicalQueryString(query: Record<string, string>): string {
  const keys = Object.keys(query).sort()
  return keys.map((key) => `${awsUriEncode(key)}=${awsUriEncode(query[key])}`).join('&')
}

/** 头值规范化：去首尾空白，连续空白压成一个空格。 */
function normalizeHeaderValue(value: string): string {
  return value.trim().replace(/\s+/g, ' ')
}

/** 时间戳格式：`20150830T123600Z`（UTC）。 */
export function amzDateFormat(utc: Date): string {
  const pad = (value: number, width = 2) => String(value).padStart(width, '0')
  return (
    `${pad(utc.getUTCFullYear(), 4)}${pad(utc.getUTCMonth() + 1)}${pad(utc.getUTCDate())}` +
    `T${pad(utc.getUTCHours())}${pad(utc.getUTCMinutes())}${pad(utc.getUTCSeconds())}Z`
  )
}

/** 拼规范化请求（CanonicalRequest）。 */
export function buildCanonicalRequest(input: {
  method: string
  canonicalUri: string
  canonicalQuery: string
  headers: Record<string, string>
  payloadHash: string
}): string {
  const names = Object.keys(input.headers)
    .map((name) => name.toLowerCase())
    .sort()
  const canonicalHeaders = names
    .map((name) => {
      const original = Object.keys(input.headers).find((key) => key.toLowerCase() === name)!
      return `${name}:${normalizeHeaderValue(input.headers[original])}`
    })
    .join('\n')

  return (
    `${input.method}\n` +
    `${input.canonicalUri}\n` +
    `${input.canonicalQuery}\n` +
    `${canonicalHeaders}\n` + // 注意：这一行末尾的换行由 join 之外的 \n 提供
    `\n` +
    `${names.join(';')}\n` +
    `${input.payloadHash}`
  )
}

/** 派生签名密钥：`HMAC(HMAC(HMAC(HMAC("AWS4"+SK, date), region), service), "aws4_request")`。 */
export function deriveSigningKey(input: {
  secretAccessKey: string
  dateStamp: string
  region: string
  service: string
}): Uint8Array {
  const kDate = hmacSha256(toUtf8(`AWS4${input.secretAccessKey}`), toUtf8(input.dateStamp))
  const kRegion = hmacSha256(kDate, toUtf8(input.region))
  const kService = hmacSha256(kRegion, toUtf8(input.service))
  return hmacSha256(kService, toUtf8('aws4_request'))
}

/**
 * 对一个请求签名。**不擅自增减头**：签的就是 `headers` 里给的那些
 * （`S3ObjectStore` 会显式把 `x-amz-content-sha256` 传进来）。
 */
export function signRequest(input: {
  method: string
  host: string
  path: string
  credentials: AwsCredentials
  region: string
  service: string
  nowUtc: Date
  query?: Record<string, string>
  headers?: Record<string, string>
  payload?: Uint8Array
}): SigV4Result {
  const amzDate = amzDateFormat(input.nowUtc)
  const dateStamp = amzDate.slice(0, 8)
  const payload = input.payload ?? new Uint8Array(0)
  const payloadHash = hexSha256(payload)

  const toSign: Record<string, string> = {
    host: input.host,
    'x-amz-date': amzDate,
    ...(input.headers ?? {}),
  }
  const names = Object.keys(toSign)
    .map((name) => name.toLowerCase())
    .sort()
  const signedHeaders = names.join(';')

  const canonicalRequest = buildCanonicalRequest({
    method: input.method,
    canonicalUri: canonicalUriPath(input.path),
    canonicalQuery: canonicalQueryString(input.query ?? {}),
    headers: toSign,
    payloadHash,
  })

  const scope = `${dateStamp}/${input.region}/${input.service}/aws4_request`
  const stringToSign =
    `${SIGV4_ALGORITHM}\n` + `${amzDate}\n` + `${scope}\n` + `${hexSha256(toUtf8(canonicalRequest))}`

  const signature = toHex(
    hmacSha256(
      deriveSigningKey({
        secretAccessKey: input.credentials.secretAccessKey,
        dateStamp,
        region: input.region,
        service: input.service,
      }),
      toUtf8(stringToSign),
    ),
  )

  return {
    authorization:
      `${SIGV4_ALGORITHM} ` +
      `Credential=${input.credentials.accessKeyId}/${scope}, ` +
      `SignedHeaders=${signedHeaders}, ` +
      `Signature=${signature}`,
    amzDate,
    payloadHash,
    signedHeaders,
  }
}

/**
 * 便于测试与调试：把中间产物（规范化请求、待签串）也吐出来。
 * 官方向量里这三样都有原值，逐字符对答案比只对最终签名更能定位问题。
 */
export function signRequestVerbose(input: Parameters<typeof signRequest>[0]): SigV4Result & {
  canonicalRequest: string
  stringToSign: string
} {
  const amzDate = amzDateFormat(input.nowUtc)
  const dateStamp = amzDate.slice(0, 8)
  const payload = input.payload ?? new Uint8Array(0)
  const payloadHash = hexSha256(payload)
  const toSign: Record<string, string> = {
    host: input.host,
    'x-amz-date': amzDate,
    ...(input.headers ?? {}),
  }
  const canonicalRequest = buildCanonicalRequest({
    method: input.method,
    canonicalUri: canonicalUriPath(input.path),
    canonicalQuery: canonicalQueryString(input.query ?? {}),
    headers: toSign,
    payloadHash,
  })
  const scope = `${dateStamp}/${input.region}/${input.service}/aws4_request`
  const stringToSign = `${SIGV4_ALGORITHM}\n${amzDate}\n${scope}\n${hexSha256(toUtf8(canonicalRequest))}`
  return { ...signRequest(input), canonicalRequest, stringToSign }
}

/** 把 payload Hash 相关的字节拼起来（S3 的 `x-amz-content-sha256` 用得上）。 */
export function payloadOf(text: string): Uint8Array {
  return toUtf8(text)
}

/** 仅用于测试：拼字节的工具。 */
export { concatBytes }
