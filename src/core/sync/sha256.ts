/**
 * SHA-256 与 HMAC-SHA256 —— **只为本项目的 SigV4 签名**写的纯 TypeScript 实现。
 *
 * 为什么自己写、不引依赖：
 *   1. 我们只需要两个原语（SHA-256、HMAC-SHA256），不需要一整个加密库；
 *   2. `src/core` 至今没引过任何运行时依赖，这一层要保持"纯函数、可单测、同步"；
 *   3. **正确性由 AWS 官方签名测试向量钉住**（见 `sigv4.test.ts`）——
 *      我不是"相信自己的实现"，而是拿官方原值对答案。
 *   注意：Sha256 不是"自己设计的密码学"，是一个完全公开、逐位规定的散列函数；
 *   这里也**不**用来做加密或口令存储，只用于请求签名。
 *
 * 实现上有一个小讲究：SHA-256 要用的 64 个常量 K 与 8 个初始值 H，
 * 本来是一张写死的魔数表，而它们是**前 64 个素数平方根/立方根的小数部分**。
 * 我用代码把它们算出来（`primeRootConstants`），这样源码里没有 72 个来路不明的数字，
 * 也就不会抄错——算错了会被测试向量当场抓出来。
 */

/** 前 n 个素数（用最朴素的筛法生成，避免手抄一张素数表）。 */
function firstPrimes(count: number): number[] {
  const primes: number[] = []
  for (let candidate = 2; primes.length < count; candidate += 1) {
    if (primes.every((prime) => candidate % prime !== 0)) primes.push(candidate)
  }
  return primes
}

/** `floor(frac(root(prime)) * 2^32)` —— SHA-256 的常量就是这么定义的。 */
function primeRootConstants(count: number, root: (value: number) => number): number[] {
  return firstPrimes(count).map((prime) => Math.floor((root(prime) % 1) * 2 ** 32))
}

const K = primeRootConstants(64, Math.cbrt)
const H0 = primeRootConstants(8, Math.sqrt)

/** UTF-8 编码（用平台自带的 TextEncoder，不自己处理多字节）。 */
export function toUtf8(text: string): Uint8Array {
  return new TextEncoder().encode(text)
}

/** 十六进制（小写）。 */
export function toHex(bytes: Uint8Array): string {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('')
}

function rotateRight(value: number, bits: number): number {
  return ((value >>> bits) | (value << (32 - bits))) >>> 0
}

/** SHA-256 摘要（32 字节）。 */
export function sha256(message: Uint8Array): Uint8Array {
  // 补齐：0x80，补零到 56 mod 64，末尾 8 字节大端放比特长度
  const bitLength = message.length * 8
  const paddedLength = (((message.length + 8) >> 6) + 1) << 6
  const padded = new Uint8Array(paddedLength)
  padded.set(message)
  padded[message.length] = 0x80
  const view = new DataView(padded.buffer)
  // 长度超过 2^32 比特的部分放在高 32 位（正常输入用不上，但别写错）
  view.setUint32(paddedLength - 8, Math.floor(bitLength / 2 ** 32), false)
  view.setUint32(paddedLength - 4, bitLength >>> 0, false)

  const state = H0.slice()

  for (let offset = 0; offset < paddedLength; offset += 64) {
    const w = new Uint32Array(64)
    for (let i = 0; i < 16; i += 1) w[i] = view.getUint32(offset + i * 4, false)
    for (let i = 16; i < 64; i += 1) {
      const s0 = rotateRight(w[i - 15], 7) ^ rotateRight(w[i - 15], 18) ^ (w[i - 15] >>> 3)
      const s1 = rotateRight(w[i - 2], 17) ^ rotateRight(w[i - 2], 19) ^ (w[i - 2] >>> 10)
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0
    }

    let [a, b, c, d, e, f, g, h] = state
    for (let i = 0; i < 64; i += 1) {
      const sigma1 = rotateRight(e, 6) ^ rotateRight(e, 11) ^ rotateRight(e, 25)
      const ch = (e & f) ^ (~e & g)
      const temp1 = (h + sigma1 + ch + K[i] + w[i]) >>> 0
      const sigma0 = rotateRight(a, 2) ^ rotateRight(a, 13) ^ rotateRight(a, 22)
      const maj = (a & b) ^ (a & c) ^ (b & c)
      const temp2 = (sigma0 + maj) >>> 0

      h = g
      g = f
      f = e
      e = (d + temp1) >>> 0
      d = c
      c = b
      b = a
      a = (temp1 + temp2) >>> 0
    }

    state[0] = (state[0] + a) >>> 0
    state[1] = (state[1] + b) >>> 0
    state[2] = (state[2] + c) >>> 0
    state[3] = (state[3] + d) >>> 0
    state[4] = (state[4] + e) >>> 0
    state[5] = (state[5] + f) >>> 0
    state[6] = (state[6] + g) >>> 0
    state[7] = (state[7] + h) >>> 0
  }

  const out = new Uint8Array(32)
  const outView = new DataView(out.buffer)
  state.forEach((value, index) => outView.setUint32(index * 4, value, false))
  return out
}

/** 拼接若干段字节。 */
export function concatBytes(...parts: Uint8Array[]): Uint8Array {
  const total = parts.reduce((sum, part) => sum + part.length, 0)
  const out = new Uint8Array(total)
  let offset = 0
  for (const part of parts) {
    out.set(part, offset)
    offset += part.length
  }
  return out
}

/** HMAC-SHA256（RFC 2104 的标准构造）。 */
export function hmacSha256(key: Uint8Array, message: Uint8Array): Uint8Array {
  const blockSize = 64
  const paddedKey = new Uint8Array(blockSize)
  if (key.length > blockSize) paddedKey.set(sha256(key))
  else paddedKey.set(key)

  const inner = new Uint8Array(blockSize)
  const outer = new Uint8Array(blockSize)
  for (let i = 0; i < blockSize; i += 1) {
    inner[i] = paddedKey[i] ^ 0x36
    outer[i] = paddedKey[i] ^ 0x5c
  }
  return sha256(concatBytes(outer, sha256(concatBytes(inner, message))))
}
