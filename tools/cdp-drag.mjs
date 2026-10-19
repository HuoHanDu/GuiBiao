// tools/cdp-drag.mjs —— 用 **CDP 的真输入事件** 拖一个 dockview 标签（验证"拖拽真的能用"）。
//
// 为什么不能只用页面里的合成事件：dockview 拖拽时会 `setPointerCapture`，
// 而合成的 PointerEvent 没有真实指针可捕获（会抛 NotFoundError），拖拽根本起不来。
// 只有走 CDP 的 `Input.dispatchMouseEvent` 才是**真输入**，Chromium 会照常生成 pointer 事件与指针捕获。
//
// 用法（先带 --remote-debugging-port=9222 启动应用）：
//   node tools/cdp-drag.mjs --tab 进度 --onto 导航 --where below
//   where: below | above | left | right | center
//
// 它会：记下拖动前的布局树 → 按下 → 分步移动 → 松开 → 再记一次布局树，并打印两者的差异。

import { readFileSync } from 'node:fs'

const port = process.env.GB_CDP_PORT ?? '9222'
const args = process.argv.slice(2)

function option(name, fallback) {
  const index = args.indexOf(`--${name}`)
  return index === -1 ? fallback : args[index + 1]
}

const tabText = option('tab', '进度')
const ontoText = option('onto', '导航')
const where = option('where', 'below')
// 也可以直接给 CSS 坐标（研究"按下空白处会怎样"这类问题时用得上）
const rawFromX = option('fromX', null)
const rawFromY = option('fromY', null)
const rawToX = option('toX', null)
const rawToY = option('toY', null)
const explicit = rawFromX !== null && rawFromY !== null && rawToX !== null && rawToY !== null

/** 在页面里跑一段脚本，取值回来。 */
async function evaluate(send, expression) {
  const response = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true })
  if (response.result?.exceptionDetails) {
    throw new Error(`页面里抛错了：${JSON.stringify(response.result.exceptionDetails)}`)
  }
  return response.result?.result?.value
}

const OUTLINE = readFileSync(new URL('./probes/outline.js', import.meta.url), 'utf8')

const listResponse = await fetch(`http://127.0.0.1:${port}/json/list`)
const targets = await listResponse.json()
const page = targets.find((target) => target.type === 'page' && target.webSocketDebuggerUrl)
if (!page) {
  console.error(`在 127.0.0.1:${port} 上没找到页面目标。请用带远程调试端口的方式启动应用。`)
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

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

// 拖动前后的布局树
const treeBefore = await evaluate(send, OUTLINE)

// 找到"要拖的标签"和"要落到的那一格"，算出坐标
const geometry = explicit
  ? { start: [Number(rawFromX), Number(rawFromY)], target: [Number(rawToX), Number(rawToY)] }
  : await evaluate(
      send,
      `(() => {
     const tabs = Array.from(document.querySelectorAll('.dv-tab'));
     const tab = tabs.find((node) => node.textContent.includes(${JSON.stringify(tabText)}));
     const onto = tabs.find((node) => node.textContent.includes(${JSON.stringify(ontoText)}));
     if (!tab || !onto) return { error: '找不到标签', tabs: tabs.map((n) => n.textContent) };
     const group = onto.closest('.dv-groupview');
     const tabRect = tab.getBoundingClientRect();
     const groupRect = group.getBoundingClientRect();
     const spot = {
       below:  [groupRect.left + groupRect.width / 2, groupRect.bottom - 12],
       above:  [groupRect.left + groupRect.width / 2, groupRect.top + 12],
       left:   [groupRect.left + 12, groupRect.top + groupRect.height / 2],
       right:  [groupRect.right - 12, groupRect.top + groupRect.height / 2],
       center: [groupRect.left + groupRect.width / 2, groupRect.top + groupRect.height / 2],
       // 直接落在**标签条**上（"并进这一组的标签堆"那条路）
       tab:    [groupRect.left + groupRect.width / 2, groupRect.top + 14],
     }[${JSON.stringify(where)}];
     if (!spot) return { error: '未知的 --where 值', where: ${JSON.stringify(where)} };
     return {
       tabId: tab.closest('.dv-tab')?.getAttribute('data-testid') ?? null,
       start: [Math.round(tabRect.left + tabRect.width / 2), Math.round(tabRect.top + tabRect.height / 2)],
       target: [Math.round(spot[0]), Math.round(spot[1])],
     };
   })()`,
    )

if (geometry?.error) {
  console.error(JSON.stringify(geometry, null, 1))
  socket.close()
  process.exit(1)
}

const [startX, startY] = geometry.start
const [targetX, targetY] = geometry.target

// ── 按下 ──
await send('Input.dispatchMouseEvent', {
  type: 'mousePressed',
  x: startX,
  y: startY,
  button: 'left',
  buttons: 1,
  clickCount: 1,
})
await sleep(150)

// ── 分步移动（走真输入管道，Chromium 会生成 pointermove）──
const STEPS = 12
const seenTargets = []
for (let step = 1; step <= STEPS; step += 1) {
  const x = Math.round(startX + ((targetX - startX) * step) / STEPS)
  const y = Math.round(startY + ((targetY - startY) * step) / STEPS)
  await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y, button: 'left', buttons: 1 })
  await sleep(60)
  if (step === STEPS) {
    // 拖到最后看看有没有掉落覆盖层（有就说明 dockview 真的进入拖拽状态了）
    const overlays = await evaluate(
      send,
      `Array.from(document.querySelectorAll('[class*="dv-drop-target"]')).map((node) => {
         const r = node.getBoundingClientRect();
         return node.className + ' @' + Math.round(r.x) + ',' + Math.round(r.y) + ' ' + Math.round(r.width) + 'x' + Math.round(r.height);
       }).slice(0, 6)`,
    )
    seenTargets.push(...(overlays ?? []))
  }
}

// ── 松开 ──
await send('Input.dispatchMouseEvent', {
  type: 'mouseReleased',
  x: targetX,
  y: targetY,
  button: 'left',
  buttons: 0,
  clickCount: 1,
})
await sleep(700)

const treeAfter = await evaluate(send, OUTLINE)

console.log(
  JSON.stringify(
    {
      drag: `${tabText} → ${ontoText} 的 ${where}`,
      from: `${startX},${startY}`,
      to: `${targetX},${targetY}`,
      dropTargetsWhileDragging: seenTargets,
      treeBefore,
      treeAfter,
      changed: JSON.stringify(treeBefore) !== JSON.stringify(treeAfter),
    },
    null,
    1,
  ),
)

socket.close()
