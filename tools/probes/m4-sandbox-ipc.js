// 开发期探针：沙箱里能不能通过 Tauri 的 IPC 调到 Rust 命令（这是"读不到你的库"的关键一测）。
(async () => {
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
  const shell = await import('/src/shell/tauri.ts')
  const api = window.__gbApi

  const PANEL_ID = 'sandbox-ipc-probe'
  const DEFINITION_ID = 'sandbox-ipc-probe'

  const html = `
<div id="out">探测中…</div>
<script>
(async function () {
  var r = {}
  async function probe(name, fn) {
    try { var value = await fn(); r[name] = 'ALLOWED: ' + String(value).slice(0, 80) }
    catch (e) { r[name] = 'blocked: ' + ((e && (e.name + ': ' + e.message)) || e) }
  }
  await probe('internals.invoke(count_rows)', function () {
    return window.__TAURI_INTERNALS__.invoke('count_rows', { table: 'task' })
  })
  await probe('internals.invoke(db_path)', function () {
    return window.__TAURI_INTERNALS__.invoke('db_path')
  })
  await probe('ipc.postMessage', function () {
    // 老式通道：只测能不能发出去（收不到回包也算能发）
    window.ipc.postMessage(JSON.stringify({ cmd: 'count_rows' }))
    return 'posted'
  })
  r.keys = Object.keys(window).filter(function (k) { return /tauri|ipc/i.test(k) }).join(',')
  parent.postMessage({ type: 'gb:security-test', results: r }, '*')
})()
<\/script>`

  await shell.writeStoredDefinition(
    JSON.stringify({
      id: DEFINITION_ID,
      type: 'sandbox',
      title: '沙箱 IPC 探测',
      props: { html },
      data: [],
      version: 1,
    }),
  )

  const reload = () =>
    Array.from(document.querySelectorAll('button')).find((node) =>
      (node.textContent ?? '').includes('重新读一次'),
    )
  reload()?.click()
  await sleep(900)

  const collected = []
  const listener = (event) => {
    if (event.data && event.data.type === 'gb:security-test') collected.push(event.data.results)
  }
  window.addEventListener('message', listener)

  api.addPanel({ id: PANEL_ID, component: 'sandbox', title: '沙箱 IPC 探测' })
  await sleep(3000)
  window.removeEventListener('message', listener)

  api.getPanel(PANEL_ID)?.api.close()
  await sleep(300)
  await shell.deleteStoredDefinition(DEFINITION_ID)
  reload()?.click()
  await sleep(300)

  return JSON.stringify({ reported: collected[0] ?? null }, null, 1)
})()
