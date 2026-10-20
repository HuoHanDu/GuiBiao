// 开发期探针：沙箱里有没有会话令牌（应当没有：Rust 只把令牌 eval 进主框架）
(async () => {
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
  const shell = await import('/src/shell/tauri.ts')
  const api = window.__gbApi
  const reload = () =>
    Array.from(document.querySelectorAll('button')).find((node) =>
      (node.textContent ?? '').includes('重新读一次'),
    )

  const ID = 'sandbox-token-probe'
  const html = `
<p>探测中…</p>
<script>
(function () {
  var r = {
    tokenInSandbox: typeof window.__GB_TOKEN__,
    tokenValue: String(window.__GB_TOKEN__ ?? '(无)').slice(0, 8),
  }
  try { r.parentToken = typeof parent.__GB_TOKEN__ } catch (e) { r.parentToken = 'blocked: ' + e.name }
  parent.postMessage({ type: 'gb:security-test', results: r }, '*')
})()
<\/script>`

  await shell.writeStoredDefinition(
    JSON.stringify({ id: ID, type: 'sandbox', title: '令牌探测', props: { html }, data: [], version: 1 }),
  )
  reload()?.click()
  await sleep(900)

  const got = []
  const listener = (event) => {
    if (event.data && event.data.type === 'gb:security-test') got.push(event.data.results)
  }
  window.addEventListener('message', listener)
  api.addPanel({ id: ID, component: 'sandbox', title: '令牌探测' })
  await sleep(2500)
  window.removeEventListener('message', listener)

  const mainToken = String(window.__GB_TOKEN__ ?? '').slice(0, 8)

  api.getPanel(ID)?.api.close()
  await sleep(250)
  await shell.deleteStoredDefinition(ID)
  reload()?.click()
  await sleep(250)

  return JSON.stringify({ mainPageTokenPrefix: mainToken, sandboxReported: got[0] ?? null }, null, 1)
})()
