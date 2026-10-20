// 诊断：沙箱里 Tauri 全局对象的属性描述符（能不能删、能不能改）与 invoke 的实际行为
(async () => {
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
  const shell = await import('/src/shell/tauri.ts')
  const api = window.__gbApi
  const reload = () =>
    Array.from(document.querySelectorAll('button')).find((node) =>
      (node.textContent ?? '').includes('重新读一次'),
    )

  const html = `
<p id="o">…</p>
<script>
(function () {
  var r = { stage: 'descriptor' }
  function describe(name) {
    var d = Object.getOwnPropertyDescriptor(window, name)
    if (!d) { return 'absent' }
    return 'configurable=' + d.configurable + ', writable=' + d.writable + ', enumerable=' + d.enumerable +
      ', type=' + typeof d.value
  }
  r.tauriInternals = describe('__TAURI_INTERNALS__')
  r.tauri = describe('__TAURI__')
  r.ipc = describe('ipc')
  r.invokeType = typeof (window.__TAURI_INTERNALS__ && window.__TAURI_INTERNALS__.invoke)
  // 直接试"删除"并回报结果
  var deleted = false
  try { deleted = delete window.__TAURI_INTERNALS__ } catch (e) { deleted = 'threw: ' + e.name }
  r.deleteResult = String(deleted)
  r.afterDelete = typeof window.__TAURI_INTERNALS__
  // 沙箱里能不能自由 eval（CSP 若不含 unsafe-eval 就该被拒）
  try { r.evalResult = 'ALLOWED: ' + eval('1+1') } catch (e) { r.evalResult = 'blocked: ' + e.name }
  try { r.functionCtor = 'ALLOWED: ' + new Function('return 1')() } catch (e) { r.functionCtor = 'blocked: ' + e.name }
  parent.postMessage({ type: 'gb:security-test', results: r }, '*')
})()
<\/script>`

  await shell.writeStoredDefinition(
    JSON.stringify({ id: 'sandbox-desc', type: 'sandbox', title: '沙箱属性诊断', props: { html }, data: [], version: 1 }),
  )
  reload()?.click()
  await sleep(900)

  const got = []
  const listener = (event) => {
    if (event.data && event.data.type === 'gb:security-test') got.push(event.data.results)
  }
  window.addEventListener('message', listener)
  api.addPanel({ id: 'sandbox-desc', component: 'sandbox', title: '沙箱属性诊断' })
  await sleep(2500)
  window.removeEventListener('message', listener)

  api.getPanel('sandbox-desc')?.api.close()
  await sleep(250)
  await shell.deleteStoredDefinition('sandbox-desc')
  reload()?.click()
  await sleep(250)

  return JSON.stringify({ reported: got[0] ?? null }, null, 1)
})()
