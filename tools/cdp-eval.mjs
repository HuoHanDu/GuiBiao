// tools/cdp-eval.mjs —— 在**运行中的圭表窗口**里执行一段页面脚本（或点一个元素）。
//
// 为什么需要它：WebView2 的 DOM 不暴露给 Windows UI Automation，
// 所以"点一下按钮对不对"没法用 UIA 验。WebView2 支持 Chromium 的远程调试协议（CDP），
// 用 `WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS=--remote-debugging-port=9222` 启动就能连上去。
//
// 用法：
//   # 先这样启动（不要用普通的 pnpm tauri dev）
//   $env:WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS='--remote-debugging-port=9222'; pnpm tauri dev
//
//   node tools/cdp-eval.mjs "document.title"
//   node tools/cdp-eval.mjs --click ".app__action:nth-child(2)"
//   node tools/cdp-eval.mjs --click ".status__reload"
//   node tools/cdp-eval.mjs --file tools/probe.js     # 脚本里有引号时用这个，省得跟 shell 打架
//
// 只连本机回环端口，不对外；调完就断开。用的是 Node 自带的 fetch/WebSocket（无需装依赖）。

import { readFileSync } from 'node:fs'

const port = process.env.GB_CDP_PORT ?? '9222'
const args = process.argv.slice(2)

function usage() {
  console.error('用法：node tools/cdp-eval.mjs [--click <selector> | --file <脚本> | <js 表达式>]')
  process.exit(2)
}

let expression
if (args[0] === '--click') {
  const selector = args[1]
  if (!selector) usage()
  expression = `(() => { const el = document.querySelector(${JSON.stringify(selector)});
    if (!el) return { ok: false, error: '找不到元素 ' + ${JSON.stringify(selector)} };
    el.click();
    return { ok: true, text: (el.textContent || '').trim() }; })()`
} else if (args[0] === '--file') {
  if (!args[1]) usage()
  expression = readFileSync(args[1], 'utf8')
} else {
  expression = args.join(' ') || 'document.title'
}

const listResponse = await fetch(`http://127.0.0.1:${port}/json/list`)
const targets = await listResponse.json()
const page = targets.find((target) => target.type === 'page' && target.webSocketDebuggerUrl)
if (!page) {
  console.error(`在 127.0.0.1:${port} 上没找到页面目标。`)
  console.error('请用带远程调试端口的方式重启应用：')
  console.error("  $env:WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS='--remote-debugging-port=9222'; pnpm tauri dev")
  process.exit(1)
}

const socket = new WebSocket(page.webSocketDebuggerUrl)
await new Promise((resolve, reject) => {
  socket.onopen = resolve
  socket.onerror = () => reject(new Error('连不上 CDP WebSocket'))
})

let nextId = 0
function send(method, params) {
  return new Promise((resolve) => {
    const id = ++nextId
    const onMessage = (event) => {
      const message = JSON.parse(event.data)
      if (message.id !== id) return
      socket.removeEventListener('message', onMessage)
      resolve(message)
    }
    socket.addEventListener('message', onMessage)
    socket.send(JSON.stringify({ id, method, params }))
  })
}

const evaluation = await send('Runtime.evaluate', {
  expression,
  returnByValue: true,
  awaitPromise: true,
})

const result = evaluation.result?.result
if (evaluation.result?.exceptionDetails) {
  console.error('页面里抛错了：', JSON.stringify(evaluation.result.exceptionDetails, null, 1))
  socket.close()
  process.exit(1)
}

console.log(JSON.stringify(result?.value ?? result, null, 1))
socket.close()
