// 验收 P0：沙箱卡片用 gbQuery 主动查库，并拒绝越界请求
(async () => {
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
  const shell = await import('/src/shell/tauri.ts')
  const api = window.__gbApi
  const reload = () =>
    Array.from(document.querySelectorAll('button')).find((node) =>
      (node.textContent ?? '').includes('重新读一次'),
    )

  const html = `
<h2 style="margin:0 0 .5rem;font-family:var(--gb-font-display);font-size:var(--gb-text-md)">沙箱自己查库</h2>
<pre id="out" style="margin:0;font-family:var(--gb-font-data);font-size:var(--gb-text-xs);white-space:pre-wrap"></pre>
<script>
  async function run() {
    var report = { steps: [] }
    try {
      // ① 正常查询：未完成的待办
      var open = await gbQuery({ table: 'task', filter: 'open', columns: ['title'], limit: 20 })
      report.steps.push({ step: 'open', rows: open.rows.length, columns: open.columns })
      // ② 再查一次（验并发/配额不会误伤）
      var all = await gbQuery({ table: 'task', limit: 200 })
      report.steps.push({ step: 'all', rows: all.rows.length })
      // ③ 越界请求：不存在的表 → 应该被拒
      try {
        await gbQuery({ table: 'secret' })
        report.steps.push({ step: 'secret', result: '没被拒（不对）' })
      } catch (error) {
        report.steps.push({ step: 'secret', rejected: String(error.message) })
      }
      // ④ 越界请求：列名注入 → 应该被拒
      try {
        await gbQuery({ table: 'task', columns: ['title; DROP TABLE task'] })
        report.steps.push({ step: 'inject', result: '没被拒（不对）' })
      } catch (error) {
        report.steps.push({ step: 'inject', rejected: String(error.message) })
      }
    } catch (error) {
      report.error = String(error && error.message ? error.message : error)
    }
    document.getElementById('out').textContent = JSON.stringify(report, null, 1)
    parent.postMessage({ type: 'gb:probe', report: report }, '*')
  }
  run()
</script>`

  const seen = []
  const listener = (event) => {
    if (event.data && event.data.type === 'gb:probe') seen.push(event.data.report)
  }
  window.addEventListener('message', listener)

  const definition = {
    id: 'sandbox-rpc-demo',
    type: 'sandbox',
    title: '沙箱查库演示',
    version: 1,
    props: { title: '沙箱查库演示', html },
    data: [],
  }
  await shell.writeStoredDefinition(JSON.stringify(definition))
  reload()?.click()
  await sleep(900)
  if (!api.getPanel('sandbox-rpc-demo')) {
    api.addPanel({ id: 'sandbox-rpc-demo', component: 'sandbox', title: '沙箱查库演示' })
  }
  await sleep(3500)

  window.removeEventListener('message', listener)
  return JSON.stringify({ 沙箱自报: seen[0] ?? null }, null, 1)
})()
