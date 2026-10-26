// 端到端演示：采集器每 5 秒抓本地示例站 → 落库 → 显示卡读库渲染
(async () => {
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
  const shell = await import('/src/shell/tauri.ts')
  const api = window.__gbApi
  const reload = () =>
    Array.from(document.querySelectorAll('button')).find((node) =>
      (node.textContent ?? '').includes('重新读一次'),
    )

  const collectorHtml = [
    '<style>',
    '  body { padding: 10px }',
    '  .big { font-family: var(--gb-font-display); font-size: var(--gb-text-2xl); color: var(--gb-accent) }',
    '  .muted { color: var(--gb-ink-soft); font-size: var(--gb-text-xs) }',
    '</style>',
    '<div class="muted">采集器 · 每 5 秒抓一次 http://127.0.0.1:8123/feed</div>',
    '<div class="big" id="last">—</div>',
    '<div class="muted" id="log">准备中…</div>',
    '<script>',
    '  var logLines = []',
    '  function note(text) {',
    '    logLines.unshift(new Date().toLocaleTimeString() + " " + text)',
    '    logLines = logLines.slice(0, 4)',
    '    document.getElementById("log").textContent = logLines.join(" ｜ ")',
    '  }',
    '  async function capture() {',
    '    try {',
    '      var res = await gbFetch("http://127.0.0.1:8123/feed")',
    '      var data = JSON.parse(res.text)',
    '      var written = await gbWrite("demo-feed", [data])',
    '      document.getElementById("last").textContent = data.value',
    '      note("抓到 tick=" + data.tick + " value=" + data.value + " → 写入 " + written + " 行")',
    '    } catch (error) {',
    '      note("失败：" + (error && error.message))',
    '    }',
    '  }',
    '  capture()',
    '  setInterval(capture, 5000)',
    '</' + 'script>',
  ].join('\n')

  const viewHtml = [
    '<style>',
    '  body { padding: 10px }',
    '  table { border-collapse: collapse; width: 100%; font-size: var(--gb-text-xs) }',
    '  td { padding: 2px 4px; border-bottom: 1px solid var(--gb-hairline) }',
    '  .big { font-family: var(--gb-font-display); font-size: var(--gb-text-2xl); color: var(--gb-ok) }',
    '  .muted { color: var(--gb-ink-soft); font-size: var(--gb-text-xs) }',
    '</style>',
    '<div class="muted">卡片 · 读 collector_row（不联网）</div>',
    '<div class="big" id="latest">—</div>',
    '<table id="rows"></table>',
    '<script>',
    '  async function refresh() {',
    '    try {',
    '      var result = await gbQuery({ table: "collector_row", columns: ["payload_json", "fetched_at_us"], limit: 50 })',
    '      var rows = result.rows.map(function (row) { return JSON.parse(row.payload_json) })',
    '      rows.sort(function (a, b) { return b.tick - a.tick })',
    '      document.getElementById("latest").textContent = rows.length ? rows[0].value : "还没有数据"',
    '      document.getElementById("rows").innerHTML = rows.slice(0, 5).map(function (row) {',
    '        return "<tr><td>tick " + row.tick + "</td><td>" + row.value + "</td><td>" + (row.servedAt || "") + "</td></tr>"',
    '      }).join("")',
    '      parent.postMessage({ type: "gb:probe", stage: "refreshed", total: rows.length, latest: rows.length ? rows[0].value : null }, "*")',
    '    } catch (error) {',
    '      parent.postMessage({ type: "gb:probe", stage: "failed", message: String(error && error.message) }, "*")',
    '    }',
    '  }',
    '  refresh()',
    '  setInterval(refresh, 3000)',
    '</' + 'script>',
  ].join('\n')

  const seen = []
  window.addEventListener('message', (event) => {
    if (event.data && event.data.type === 'gb:probe') seen.push(event.data)
  })

  await shell.writeStoredDefinition(
    JSON.stringify({
      id: 'demo-feed-collector',
      type: 'sandbox',
      title: '本地示例站采集器',
      version: 1,
      props: {
        title: '本地示例站采集器',
        role: 'collector',
        allowHosts: ['127.0.0.1'],
        html: collectorHtml,
      },
      data: [],
    }),
  )
  await shell.writeStoredDefinition(
    JSON.stringify({
      id: 'demo-feed-view',
      type: 'sandbox',
      title: '采集结果',
      version: 1,
      props: { title: '采集结果', html: viewHtml },
      data: [],
    }),
  )
  reload()?.click()
  await sleep(900)
  if (!api.getPanel('demo-feed-collector')) {
    api.addPanel({ id: 'demo-feed-collector', component: 'sandbox', title: '本地示例站采集器' })
  }
  if (!api.getPanel('demo-feed-view')) {
    api.addPanel({ id: 'demo-feed-view', component: 'sandbox', title: '采集结果' })
  }
  api.getPanel('demo-feed-collector')?.api.setActive()
  // 等两轮采集（5 秒一次）+ 一次刷新
  await sleep(13000)
  api.getPanel('demo-feed-view')?.api.setActive()
  await sleep(4000)

  const stored = await shell.queryRows({ table: 'collector_row', limit: 100 })
  const ticks = stored.rows
    .map((row) => {
      try {
        return JSON.parse(row.payload_json).tick
      } catch {
        return null
      }
    })
    .filter((tick) => typeof tick === 'number')

  return JSON.stringify(
    {
      "显示的刷新记录": seen.filter((item) => item.stage === 'refreshed').slice(-3),
      "采集行数": stored.rows.length,
      "抓到的tick": ticks.slice(-6),
      "tick各不相同": new Set(ticks).size === ticks.length && ticks.length > 1,
    },
    null,
    1,
  )
})()
