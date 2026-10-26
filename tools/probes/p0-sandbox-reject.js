// 验收：越界请求必须被内核拒绝（表名、注入列名、超量请求）
(async () => {
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
  const shell = await import('/src/shell/tauri.ts')
  const api = window.__gbApi
  const reload = () =>
    Array.from(document.querySelectorAll('button')).find((node) =>
      (node.textContent ?? '').includes('重新读一次'),
    )

  const html = [
    '<p id="out">跑中…</p>',
    '<script>',
    '  var lines = []',
    '  function note(label, text) { lines.push(label + " → " + text); document.getElementById("out").textContent = lines.join("\\n") }',
    '  async function attempt(label, spec) {',
    '    try { await gbQuery(spec); note(label, "没被拒（不对）") }',
    '    catch (error) { note(label, error.message) }',
    '  }',
    '  (async function () {',
    '    await attempt("不存在的表", { table: "secret" })',
    '    await attempt("注入列名", { table: "task", columns: ["title; DROP TABLE task"] })',
    '    await attempt("条数超限", { table: "task", limit: 9999 })',
    '    await attempt("过滤名不认识", { table: "task", filter: "weird" })',
    '    parent.postMessage({ type: "gb:probe", results: lines }, "*")',
    '  })()',
    '</' + 'script>',
  ].join('\n')

  const seen = []
  const listener = (event) => {
    if (event.data && event.data.type === 'gb:probe') seen.push(event.data.results)
  }
  window.addEventListener('message', listener)

  await shell.writeStoredDefinition(
    JSON.stringify({
      id: 'sandbox-reject-test',
      type: 'sandbox',
      title: '越界测试',
      version: 1,
      props: { title: '越界测试', html },
      data: [],
    }),
  )
  reload()?.click()
  await sleep(900)
  if (!api.getPanel('sandbox-reject-test')) {
    api.addPanel({ id: 'sandbox-reject-test', component: 'sandbox', title: '越界测试' })
  }
  api.getPanel('sandbox-reject-test')?.api.setActive()
  await sleep(4000)

  window.removeEventListener('message', listener)
  return JSON.stringify({ 越界结果: seen[0] ?? null }, null, 1)
})()
