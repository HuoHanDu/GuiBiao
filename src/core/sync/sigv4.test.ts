import { describe, expect, it } from 'vitest'
import {
  EMPTY_PAYLOAD_HASH,
  amzDateFormat,
  awsUriEncode,
  canonicalQueryString,
  canonicalUriPath,
  hexSha256,
  signRequest,
  signRequestVerbose,
} from './sigv4'
import { hmacSha256, sha256, toHex, toUtf8 } from './sha256'

/**
 * **官方向量对答案**（不是"我觉得对"）。
 *
 * 出处：AWS 官方 SigV4 签名测试套件（CRT 那套），镜像在
 * `github.com/awslabs/aws-sdk-rust` 的 `sdk/aws-sigv4/aws-signing-test-suite/v4/`。
 * 每个用例目录里有 `request.txt`（原始请求）、`context.json`（AK/SK/region/service/时间）、
 * `header-canonical-request.txt`、`header-string-to-sign.txt`、`header-signature.txt`、
 * `header-signed-request.txt`（含完整 Authorization 头）。
 * 下面每个 `官方原值` 都是**从那些文件里抄下来的**，原始 URL 标在每段注释上。
 *
 * 三个用例覆盖了三件最容易写错的事：
 *   · get-vanilla —— 最基本的路径（先把"能算对"钉住）
 *   · get-unreserved —— URI 编码（哪些字符不能编码）
 *   · get-vanilla-query-order-key-case —— 查询串要按 key 排序（不是按书写顺序）
 */

/** `context.json` 里三个用例共用同一份凭据与时间戳。 */
const CONTEXT = {
  credentials: {
    accessKeyId: 'AKIDEXAMPLE',
    secretAccessKey: 'wJalrXUtnFEMI/K7MDENG+bPxRfiCYEXAMPLEKEY',
  },
  region: 'us-east-1',
  service: 'service',
  nowUtc: new Date('2015-08-30T12:36:00Z'),
}

const HOST = 'example.amazonaws.com'

describe('SHA-256 / HMAC-SHA256', () => {
  it('空串摘要就是官方规范化请求里那个值（e3b0c442…）', () => {
    expect(EMPTY_PAYLOAD_HASH).toBe(
      'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
    )
  })

  it('摘要与 HMAC 都是 32 字节，十六进制是小写 64 位', () => {
    expect(toHex(sha256(toUtf8('abc')))).toHaveLength(64)
    expect(toHex(hmacSha256(toUtf8('key'), toUtf8('data')))).toHaveLength(64)
    expect(hexSha256(toUtf8('abc'))).toBe(hexSha256(toUtf8('abc')))
    expect(hexSha256(toUtf8('abc'))).not.toBe(hexSha256(toUtf8('abd')))
  })

  it('密钥超过 64 字节时先摘要（HMAC 的规定动作）', () => {
    const longKey = toUtf8('k'.repeat(100))
    expect(toHex(hmacSha256(longKey, toUtf8('m')))).toHaveLength(64)
  })
})

describe('get-vanilla —— 官方原值逐字符比对', () => {
  // 出处：…/v4/get-vanilla/header-canonical-request.txt
  const OFFICIAL_CANONICAL_REQUEST =
    'GET\n/\n\nhost:example.amazonaws.com\nx-amz-date:20150830T123600Z\n\nhost;x-amz-date\ne3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855'
  // 出处：…/v4/get-vanilla/header-string-to-sign.txt
  const OFFICIAL_STRING_TO_SIGN =
    'AWS4-HMAC-SHA256\n20150830T123600Z\n20150830/us-east-1/service/aws4_request\nbb579772317eb040ac9ed261061d46c1f17a8133879d6129b6e1c25292927e63'
  // 出处：…/v4/get-vanilla/header-signed-request.txt
  const OFFICIAL_AUTHORIZATION =
    'AWS4-HMAC-SHA256 Credential=AKIDEXAMPLE/20150830/us-east-1/service/aws4_request, SignedHeaders=host;x-amz-date, Signature=5fa00fa31553b73ebf1942676e86291e8372ff2a2260956d9b8aae1d763fbf31'

  const result = signRequestVerbose({ method: 'GET', host: HOST, path: '/', ...CONTEXT })

  it('规范化请求一字不差', () => {
    expect(result.canonicalRequest).toBe(OFFICIAL_CANONICAL_REQUEST)
  })

  it('待签串一字不差（顺带验证了规范化请求的 SHA256）', () => {
    expect(result.stringToSign).toBe(OFFICIAL_STRING_TO_SIGN)
  })

  it('Authorization 头一字不差', () => {
    expect(result.authorization).toBe(OFFICIAL_AUTHORIZATION)
  })

  it('时间戳格式与签名头列表', () => {
    expect(result.amzDate).toBe('20150830T123600Z')
    expect(result.signedHeaders).toBe('host;x-amz-date')
  })
})

describe('get-unreserved —— URI 编码只放过 unreserved 字符', () => {
  // 出处：…/v4/get-unreserved/header-signed-request.txt
  const OFFICIAL_SIGNATURE = '07ef7494c76fa4850883e2b006601f940f8a34d404d0cfa977f52a65bbf5f24f'
  const PATH = '/-._~0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz'

  it('签名与官方一致', () => {
    const result = signRequest({ method: 'GET', host: HOST, path: PATH, ...CONTEXT })
    expect(result.authorization).toContain(`Signature=${OFFICIAL_SIGNATURE}`)
  })

  it('这些字符一个都不编码', () => {
    expect(awsUriEncode('-._~')).toBe('-._~')
    expect(awsUriEncode('AZaz09')).toBe('AZaz09')
  })

  it('其它字符按字节 %XX 大写；空格是 %20 不是 +', () => {
    expect(awsUriEncode(' ')).toBe('%20')
    expect(awsUriEncode('/')).toBe('%2F')
    expect(awsUriEncode('+')).toBe('%2B')
    expect(awsUriEncode('中文')).toBe('%E4%B8%AD%E6%96%87')
  })

  it('路径逐段编码，分隔符 / 保留', () => {
    expect(canonicalUriPath('/a b/c')).toBe('/a%20b/c')
    expect(canonicalUriPath('')).toBe('/')
  })
})

describe('get-vanilla-query-order-key-case —— 查询串按 key 排序', () => {
  // 出处：…/v4/get-vanilla-query-order-key-case/header-signed-request.txt
  // request.txt 写的是 `GET /?Param2=value2&Param1=value1`
  const OFFICIAL_SIGNATURE = 'b97d918cfa904a5beff61c982a1b6f458b799221646efd99d3219ec94cdf2500'

  it('签名与官方一致（说明我们按 Param1 在前排了）', () => {
    const result = signRequest({
      method: 'GET',
      host: HOST,
      path: '/',
      query: { Param2: 'value2', Param1: 'value1' },
      ...CONTEXT,
    })
    expect(result.authorization).toContain(`Signature=${OFFICIAL_SIGNATURE}`)
  })

  it('规范化查询串是按 key 排序后的样子', () => {
    expect(canonicalQueryString({ Param2: 'value2', Param1: 'value1' })).toBe(
      'Param1=value1&Param2=value2',
    )
    expect(canonicalQueryString({})).toBe('')
  })
})

describe('给 S3 用的时候要注意的几件事', () => {
  it('PUT 的 body 会进 payloadHash（空 body 与有 body 不同）', () => {
    const body = toUtf8('{"format":"guibiao.snapshot"}')
    const empty = signRequest({ method: 'PUT', host: HOST, path: '/b/o', ...CONTEXT })
    const withBody = signRequest({
      method: 'PUT',
      host: HOST,
      path: '/b/o',
      payload: body,
      headers: { 'x-amz-content-sha256': hexSha256(body) },
      ...CONTEXT,
    })
    expect(empty.payloadHash).toBe(EMPTY_PAYLOAD_HASH)
    expect(withBody.payloadHash).not.toBe(EMPTY_PAYLOAD_HASH)
    // 多签一个头，SignedHeaders 也要跟着变（否则服务端算不出同一个签名）
    expect(withBody.signedHeaders).toBe('host;x-amz-content-sha256;x-amz-date')
  })

  it('时间戳按 UTC 格式化，不受本地时区影响', () => {
    // 本机是 +08:00：本地 2015-08-30 20:36 也应该是同一个 Z 时间
    expect(amzDateFormat(new Date('2015-08-30T12:36:00Z'))).toBe('20150830T123600Z')
    expect(amzDateFormat(new Date(Date.UTC(2015, 7, 30, 12, 36, 0)))).toBe('20150830T123600Z')
  })
})
