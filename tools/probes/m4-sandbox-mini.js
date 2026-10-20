// 开发期探针：分两步验沙箱
//   第一步：最小 HTML 能不能把消息发出来（证明"沙箱活着、通道通"）
//   第二步：沙箱里能不能通过 Tauri 的 IPC 调到 Rust 命令（这是"读不到你的库"的关键一测）
(async () => {
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
  const shell = await import('/src/shell/tauri.ts')
  const api = window.__gbApi
  const reload = () =>
    Array.from(document.querySelectorAll('button')).find((node) =>
      (node.textContent ?? '').includes('重新读一次'),
    )

  const collect = (durationMs) =>
    new Promise((resolve) => {
      const got = []
      const listener = (event) => {
        if (event.data && event.data.type === 'gb:security-test') got.push(event.data.results)
      }
      window.addEventListener('message', listener)
      setTimeout(() => {
        window.removeEventListener('message', listener)
        resolve(got)
      }, durationMs)
    })

  async function run(label, html, panelId, durationMs) {
    await shell.writeStoredDefinition(
      JSON.stringify({
        id: panelId,
        type: 'sandbox',
        title: label,
        props: { html },
        data: [],
        version: 1,
      }),
    )
    reload()?.click()
    await sleep(900)

    const pending = collect(durationMs)
    api.addPanel({ id: panelId, component: 'sandbox', title: label })
    const got = await pending

    const content = api
      .getPanel(panelId)
      ?.group.element.querySelector('.dv-content-container')
      ?.innerHTML?.slice(0, 160)
    api.getPanel(panelId)?.api.close()
    await sleep(250)
    await shell.deleteStoredDefinition(panelId)
    reload()?.click()
    await sleep(250)

    return { label, reported: got[0] ?? null, messages: got.length, content }
  }

  // ① 最小：能发消息吗
  const minimal = await run(
    '最小沙箱',
    `<p id="o">hi</p>
<script>
window.addEventListener('message', function () {
  parent.postMessage({ type: 'gb:security-test', results: { stage: 'minimal', gotData: true } }, '*')
})
parent.postMessage({ type: 'gb:security-test', results: { stage: 'minimal', injected: typeof window.__TAURI_INTERNALS__ } }, '*')
<\/script>`,
    'sandbox-mini-1',
    2500,
  )

  // ② IPC：能不能调到 Rust
  const ipc = await run(
    '沙箱 IPC 探测',
    `<p id="o">探测中…</p>
<script>
(async function () {
  var r = { stage: 'ipc' }
  async function probe(name, fn) {
    try {
      var value = await Promise.race([
        fn(),
        new Promise(function (_, reject) { setTimeout(function () { reject(new Error('timeout')) }, 1200) })
      ])
      r[name] = 'ALLOWED: ' + String(value).slice(0, 80)
    } catch (e) {
      r[name] = 'blocked: ' + ((e && (e.name + ': ' + e.message)) || String(e))
    }
  }
  await probe('invoke(count_rows)', function () {
    return window.__TAURI_INTERNALS__.invoke('count_rows', { table: 'task' })
  })
  await probe('invoke(db_path)', function () {
    return window.__TAURI_INTERNALS__.invoke('db_path')
  })
  r.tauriKeys = Object.keys(window).filter(function (k) { return /tauri|ipc/i.test(k) }).join(',')
  parent.postMessage({ type: 'gb:security-test', results: r }, '*')
})()
<\/script>`,
    'sandbox-ipc-1',
    5000,
  )

  return JSON.stringify({ minimal, ipc }, null, 1)
})()
