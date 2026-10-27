// 本地示例站：每 3 秒变一次内容，用来验证"采集器抓 → 存库 → 卡片显示"
// 只监听回环，跑完 Ctrl+C 即可；端口 8123。
import { createServer } from 'node:http'

const started = Date.now()
let tick = 0

setInterval(() => {
  tick += 1
}, 3000)

const server = createServer((request, response) => {
  const url = new URL(request.url ?? '/', 'http://127.0.0.1:8123')
  if (url.pathname === '/feed') {
    // 用来验证采集凭据：没带正确 Bearer 就 401
    const token = request.headers.authorization ?? ''
    if (token !== 'Bearer demo-token') {
      response.writeHead(401, { 'content-type': 'application/json; charset=utf-8' })
      response.end(JSON.stringify({ error: 'unauthorized', hint: '需要 Bearer demo-token' }))
      return
    }
    const body = JSON.stringify({
      tick,
      // 每次抓都会变：tick 每 3 秒 +1，秒数也在走
      value: 40 + ((tick * 7) % 60),
      servedAt: new Date().toISOString(),
      uptimeSeconds: Math.round((Date.now() - started) / 1000),
    })
    response.writeHead(200, {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
    })
    response.end(body)
    return
  }
  response.writeHead(200, { 'content-type': 'text/plain; charset=utf-8' })
  response.end(`示例站：GET /feed 取数据（每 3 秒变一次）。当前 tick=${tick}\n`)
})

server.listen(8123, '127.0.0.1', () => {
  console.log('示例站在跑：http://127.0.0.1:8123/feed')
})
