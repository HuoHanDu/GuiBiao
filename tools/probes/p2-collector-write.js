// 验收 P2 第一步：采集结果能落库、卡片能读回来
(async () => {
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
  const shell = await import('/src/shell/tauri.ts')
  const api = window.__gbApi
  const reload = () =>
    Array.from(document.querySelectorAll('button')).find((node) =>
      (node.textContent ?? '').includes('重新读一次'),
    )

  // ① 采集器卡片（role: collector）：用 gbWrite 把"抓到的"行写进库
  const collectorHtml = [
    '<p id="out">采集中…</p>',
    '<script>',
    '  var rows = [',
    '    { platform: "Netflix", used: 12, total: 30 },',
    '    { platform: "Spotify", used: 3, total: 30 }',
    '  ]',
    '  gbWrite("demo-source", rows)',
    '    .then(function (written) {',
    '      document.getElementById("out").textContent = "写入 " + written + " 行"',
    '      parent.postMessage({ type: "gb:probe", stage: "written", written: written }, "*")',
    '    })',
    '    .catch(function (error) {',
    '      parent.postMessage({ type: "gb:probe", stage: "write-failed", message: String(error && error.message) }, "*")',
    '    })',
    '</' + 'script>',
  ].join('\n')

  // ② 普通卡片：把它读回来（collector_row 表）
  const readerHtml = [
    '<p id="out">读取中…</p>',
    '<script>',
    '  setTimeout(function () {',
    '    gbQuery({ table: "collector_row", columns: ["source", "payload_json"], limit: 10 })',
    '      .then(function (result) {',
    '        document.getElementById("out").textContent = "读到 " + result.rows.length + " 行"',
    '        parent.postMessage({ type: "gb:probe", stage: "read", rows: result.rows }, "*")',
    '      })',
    '      .catch(function (error) {',
    '        parent.postMessage({ type: "gb:probe", stage: "read-failed", message: String(error && error.message) }, "*")',
    '      })',
    '  }, 1500)',
    '</' + 'script>',
  ].join('\n')

  const seen = []
  window.addEventListener('message', (event) => {
    if (event.data && event.data.type === 'gb:probe') seen.push(event.data)
  })

  await shell.writeStoredDefinition(
    JSON.stringify({
      id: 'demo-collector',
      type: 'sandbox',
      title: '演示采集器',
      version: 1,
      props: { title: '演示采集器', role: 'collector', html: collectorHtml },
      data: [],
    }),
  )
  await shell.writeStoredDefinition(
    JSON.stringify({
      id: 'demo-collector-reader',
      type: 'sandbox',
      title: '读采集结果',
      version: 1,
      props: { title: '读采集结果', html: readerHtml },
      data: [],
    }),
  )
  reload()?.click()
  await sleep(900)
  if (!api.getPanel('demo-collector')) {
    api.addPanel({ id: 'demo-collector', component: 'sandbox', title: '演示采集器' })
  }
  if (!api.getPanel('demo-collector-reader')) {
    api.addPanel({ id: 'demo-collector-reader', component: 'sandbox', title: '读采集结果' })
  }
  api.getPanel('demo-collector')?.api.setActive()
  await sleep(2500)
  api.getPanel('demo-collector-reader')?.api.setActive()
  await sleep(3500)

  // 直接从库里数一下（命令层证据）
  const total = await shell.queryRows({ table: 'collector_row', limit: 20 })

  return JSON.stringify({ 沙箱自报: seen, 库里的行数: total.rows.length }, null, 1)
})()
