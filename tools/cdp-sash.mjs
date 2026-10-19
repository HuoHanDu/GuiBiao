// tools/cdp-sash.mjs —— 用 **CDP 真输入** 拖一根分隔条（sash），验证"能改边框大小"。
//
// 为什么单独一个工具：拖标签和拖分隔条在页面里是两套东西（后者是 dockview 的 split-view 手柄），
// 而且**只有真输入**才动得了它们（合成指针事件没有真实指针可捕获，见 cdp-drag.mjs 的说明）。
//
// 用法：
//   node tools/cdp-sash.mjs --index 0 --dx -120      # 拖第 1 根分隔条，横向 -120px
//   node tools/cdp-sash.mjs --index 1 --dy 80        # 拖第 2 根，纵向 +80px
//
// 它会打印拖动前后的布局树（每格的 size），所以"有没有变大变小"是读出来的。

import { readFileSync } from 'node:fs'

const port = process.env.GB_CDP_PORT ?? '9222'
const args = process.argv.slice(2)
const option = (name, fallback) => {
  const index = args.indexOf(`--${name}`)
  return index === -1 ? fallback : args[index + 1]
}

const sashIndex = Number(option('index', '0'))
const dx = Number(option('dx', '0'))
const dy = Number(option('dy', '0'))

const OUTLINE = readFileSync(new URL('./probes/outline.js', import.meta.url), 'utf8')

const list = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()
const page = list.find((target) => target.type === 'page' && target.webSocketDebuggerUrl)
if (!page) {
  console.error(`在 127.0.0.1:${port} 上没找到页面目标。`)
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

async function evaluate(expression) {
  const response = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true })
  if (response.result?.exceptionDetails) {
    throw new Error(`页面里抛错了：${JSON.stringify(response.result.exceptionDetails)}`)
  }
  return response.result?.result?.value
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

const sashes = await evaluate(
  `Array.from(document.querySelectorAll('.dv-sash.dv-enabled')).map((node) => {
     const r = node.getBoundingClientRect();
     return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) };
   })`,
)

if (!Array.isArray(sashes) || sashes.length === 0) {
  console.error('没找到任何分隔条（.dv-sash.dv-enabled）——布局里可能只有一格。')
  socket.close()
  process.exit(1)
}

const sash = sashes[sashIndex]
if (sash === undefined) {
  console.error(`只有 ${sashes.length} 根分隔条，取不到第 ${sashIndex + 1} 根。`)
  socket.close()
  process.exit(1)
}

const treeBefore = await evaluate(OUTLINE)
const startX = Math.round(sash.x + sash.w / 2)
const startY = Math.round(sash.y + sash.h / 2)

await send('Input.dispatchMouseEvent', {
  type: 'mousePressed',
  x: startX,
  y: startY,
  button: 'left',
  buttons: 1,
  clickCount: 1,
})
await sleep(120)

const STEPS = 10
for (let step = 1; step <= STEPS; step += 1) {
  await send('Input.dispatchMouseEvent', {
    type: 'mouseMoved',
    x: Math.round(startX + (dx * step) / STEPS),
    y: Math.round(startY + (dy * step) / STEPS),
    button: 'left',
    buttons: 1,
  })
  await sleep(40)
}

// 拖动时分隔条应当变成高亮色（这里顺手验一下"看得见"）
const activeColor = await evaluate(
  `getComputedStyle(document.querySelectorAll('.dv-sash.dv-enabled')[${sashIndex}]).backgroundColor`,
)

await send('Input.dispatchMouseEvent', {
  type: 'mouseReleased',
  x: Math.round(startX + dx),
  y: Math.round(startY + dy),
  button: 'left',
  buttons: 0,
  clickCount: 1,
})
await sleep(500)

const treeAfter = await evaluate(OUTLINE)

console.log(
  JSON.stringify(
    {
      sash: { index: sashIndex, rect: `${sash.w}x${sash.h}`, at: `${startX},${startY}` },
      moved: `${dx},${dy}`,
      colorWhileDragging: activeColor,
      treeBefore,
      treeAfter,
      changed: JSON.stringify(treeBefore) !== JSON.stringify(treeAfter),
    },
    null,
    1,
  ),
)

socket.close()
