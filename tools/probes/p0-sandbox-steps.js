// 逐步定位：沙箱里的脚本到底跑到哪一步
(async () => {
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
  const shell = await import('/src/shell/tauri.ts')
  const api = window.__gbApi
  const reload = () =>
    Array.from(document.querySelectorAll('button')).find((node) =>
      (node.textContent ?? '').includes('重新读一次'),
    )

  const html = [
    '<p id="stage">开始</p>',
    '<script>',
    '  var out = document.getElementById("stage")',
    '  out.textContent = "脚本已执行；gbQuery=" + (typeof window.gbQuery)',
    '  parent.postMessage({ type: "gb:probe", stage: "ran", hasGbQuery: typeof window.gbQuery }, "*")',
    '  gbQuery({ table: "task", filter: "open", columns: ["title"], limit: 5 })',
    '    .then(function (result) {',
    '      parent.postMessage({ type: "gb:probe", stage: "queried", rows: result.rows.length, columns: result.columns }, "*")',
    '    })',
    '    .catch(function (error) {',
    '      parent.postMessage({ type: "gb:probe", stage: "query-failed", message: String(error && error.message) }, "*")',
    '    })',
    '</' + 'script>',
  ].join('\n')

  const definition = {
    id: 'sandbox-step-test',
    type: 'sandbox',
    title: '分步测试',
    version: 1,
    props: { title: '分步测试', html },
    data: [],
  }

  const seen = []
  const listener = (event) => {
    if (event.data && String(event.data.type ?? '').startsWith('gb:')) seen.push(event.data)
  }
  window.addEventListener('message', listener)

  await shell.writeStoredDefinition(JSON.stringify(definition))
  reload()?.click()
  await sleep(900)
  if (!api.getPanel('sandbox-step-test')) {
    api.addPanel({ id: 'sandbox-step-test', component: 'sandbox', title: '分步测试' })
  }
  api.getPanel('sandbox-step-test')?.api.setActive()
  await sleep(6000)

  window.removeEventListener('message', listener)
  return JSON.stringify({ 消息: seen }, null, 1)
})()
