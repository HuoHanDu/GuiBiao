// 开发期探针：把一段"会自证"的 HTML 放进沙箱组件，看它到底能碰到什么（M4′ 的验收证据）。
(async () => {
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
  const shell = await import('/src/shell/tauri.ts')
  const store = await import('/src/ui/state.ts')
  const api = window.__gbApi

  const PANEL_ID = 'sandbox-probe-1'
  const DEFINITION_ID = 'sandbox-probe-1'

  const html = `
<div id="out">等待探测…</div>
<script>
(async function () {
  var r = {}
  function probe(name, fn) {
    try { r[name] = 'allowed: ' + String(fn()).slice(0, 60) }
    catch (e) { r[name] = 'blocked: ' + ((e && e.name) || e) }
  }
  probe('parent.document', function () { return parent.document.title })
  probe('parent.location.href', function () { return parent.location.href })
  probe('localStorage', function () { return localStorage.length })
  probe('document.cookie', function () { return document.cookie || '(空)' })
  probe('indexedDB.open', function () { indexedDB.open('probe'); return 'jo' })
  r.tauri = [typeof window.__TAURI__, typeof window.__TAURI_INTERNALS__, typeof window.ipc].join(' / ')
  r.origin = String(location.origin)
  try { await fetch('http://localhost:1420/@vite/client'); r.fetch = 'allowed' }
  catch (e) { r.fetch = 'blocked: ' + ((e && e.name) || e) }
  document.getElementById('out').textContent = '探测完成'
  parent.postMessage({ type: 'gb:security-test', results: r }, '*')
})()
<\/script>`

  const definition = {
    id: DEFINITION_ID,
    type: 'sandbox',
    title: '沙箱安全探测',
    props: { html, css: 'body{font:12px/1.4 monospace}' },
    data: [],
    version: 1,
  }

  await shell.writeStoredDefinition(JSON.stringify(definition))
  // 为什么要点按钮而不是直接调 store：`import()` 在这里会拿到**另一个模块实例**，
  // 刷新的是"另一个 store"，应用自己那份不知道。点状态条的「重新读一次」才是应用的真实路径。
  const reload = () =>
    Array.from(document.querySelectorAll('button')).find((node) =>
      (node.textContent ?? '').includes('重新读一次'),
    )
  reload()?.click()
  await sleep(800)

  const collected = []
  const listener = (event) => {
    const data = event.data
    if (data && data.type === 'gb:security-test') collected.push(data.results)
  }
  window.addEventListener('message', listener)

  // 打开这个格子（dockview 会按 component 名找渲染器）
  api.addPanel({ id: PANEL_ID, component: 'sandbox', title: '沙箱安全探测' })
  await sleep(2500)

  window.removeEventListener('message', listener)

  // 收尾：关格子 + 删定义
  api.getPanel(PANEL_ID)?.api.close()
  await sleep(300)
  await shell.deleteStoredDefinition(DEFINITION_ID)
  reload()?.click()
  await sleep(400)

  return JSON.stringify(
    {
      iframePresent: document.querySelectorAll('iframe.sandbox__frame').length,
      sandboxAttr: document.querySelector('iframe.sandbox__frame')?.getAttribute('sandbox') ?? null,
      reported: collected[0] ?? null,
      collectedCount: collected.length,
    },
    null,
    1,
  )
})()
