// 安装并打开一张"内核定时采集结果"卡片
(async () => {
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
  const shell = await import('/src/shell/tauri.ts')
  const api = window.__gbApi
  const reload = () =>
    Array.from(document.querySelectorAll('button')).find((node) =>
      (node.textContent ?? '').includes('重新读一次'),
    )

  const html = [
    '<style>',
    '  * { box-sizing: border-box }',
    '  body { padding: 12px 14px; display: flex; flex-direction: column; gap: 6px }',
    '  .title { font-family: var(--gb-font-display); font-size: var(--gb-text-md); color: var(--gb-ink) }',
    '  .sub { color: var(--gb-ink-soft); font-size: var(--gb-text-xs) }',
    '  .row { display: flex; align-items: baseline; gap: 8px }',
    '  .value { font-family: var(--gb-font-display); font-size: 3rem; line-height: 1; color: var(--gb-accent) }',
    '  .unit { font-size: var(--gb-text-xs); color: var(--gb-ink-soft) }',
    '  .bars { display: flex; align-items: flex-end; gap: 2px; block-size: 34px; margin-block-start: 4px }',
    '  .bar { flex: 1; background: var(--gb-accent); border-radius: 1px; min-block-size: 2px; opacity: .75 }',
    '  .bar.newest { opacity: 1; background: var(--gb-ok) }',
    '  table { border-collapse: collapse; font-family: var(--gb-font-data); font-size: var(--gb-text-xs); width: 100% }',
    '  td { padding: 1px 4px; border-bottom: 1px solid var(--gb-hairline); color: var(--gb-ink-soft) }',
    '  td.v { color: var(--gb-ink); text-align: right }',
    '  .err { color: var(--gb-alert); font-size: var(--gb-text-xs) }',
    '</style>',
    '<div class="title">内核定时采集 · 本地示例站</div>',
    '<div class="sub" id="meta">读取中…</div>',
    '<div class="row"><span class="value" id="latest">—</span><span class="unit" id="tick"></span></div>',
    '<div class="bars" id="bars"></div>',
    '<table id="rows"></table>',
    '<div class="err" id="err"></div>',
    '<script>',
    '  var SOURCE = "plan-feed"',
    '  function ago(iso) {',
    '    var seconds = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 1000))',
    '    return seconds + " 秒前"',
    '  }',
    '  async function refresh() {',
    '    try {',
    '      var result = await gbQuery({ table: "collector_row", columns: ["payload_json", "fetched_at_us"], limit: 200 })',
    '      var rows = result.rows',
    '        .map(function (row) { try { return JSON.parse(row.payload_json) } catch { return null } })',
    '        .filter(function (row) { return row && row.tick !== undefined })',
    '        .sort(function (a, b) { return b.tick - a.tick })',
    '',
    '      if (rows.length === 0) {',
    '        document.getElementById("meta").textContent = "还没有采集数据"',
    '        return',
    '      }',
    '      var newest = rows[0]',
    '      document.getElementById("latest").textContent = newest.value',
    '      document.getElementById("tick").textContent = "tick " + newest.tick',
    '      document.getElementById("meta").textContent =',
    '        "已采集 " + rows.length + " 次 · 最近一次 " + ago(newest.servedAt)',
    '',
    '      // 最近 24 次的柱状图：每根柱子是一次采集的值',
    '      var recent = rows.slice(0, 24).reverse()',
    '      var max = Math.max.apply(null, recent.map(function (row) { return row.value })) || 1',
    '      document.getElementById("bars").innerHTML = recent.map(function (row, index) {',
    '        var height = Math.max(2, Math.round((row.value / max) * 34))',
    '        var newestClass = index === recent.length - 1 ? " bar newest" : " bar"',
    '        return "<span class=\\"" + newestClass.trim() + "\\" style=\\"block-size:" + height + "px\\"></span>"',
    '      }).join("")',
    '',
    '      document.getElementById("rows").innerHTML = rows.slice(0, 5).map(function (row) {',
    '        return "<tr><td>tick " + row.tick + "</td><td>" + ago(row.servedAt) + "</td><td class=v>" + row.value + "</td></tr>"',
    '      }).join("")',
    '      document.getElementById("err").textContent = ""',
    '      parent.postMessage({ type: "gb:probe", stage: "ok", total: rows.length, latest: newest.value }, "*")',
    '    } catch (error) {',
    '      document.getElementById("err").textContent = "读取失败：" + (error && error.message)',
    '      parent.postMessage({ type: "gb:probe", stage: "failed", message: String(error && error.message) }, "*")',
    '    }',
    '  }',
    '  refresh()',
    '  setInterval(refresh, 3000)',
    '</' + 'script>',
  ].join('\n')

  const seen = []
  const listener = (event) => {
    if (event.data && event.data.type === 'gb:probe') seen.push(event.data)
  }
  window.addEventListener('message', listener)

  await shell.writeStoredDefinition(
    JSON.stringify({
      id: 'card-plan-feed',
      type: 'sandbox',
      title: '采集结果（内核定时）',
      version: 1,
      props: { title: '采集结果（内核定时）', html },
      data: [],
    }),
  )
  reload()?.click()
  await sleep(900)
  if (!api.getPanel('card-plan-feed')) {
    api.addPanel({ id: 'card-plan-feed', component: 'sandbox', title: '采集结果（内核定时）' })
  }
  api.getPanel('card-plan-feed')?.api.setActive()
  await sleep(5000)

  window.removeEventListener('message', listener)
  return JSON.stringify({ 卡片自报: seen.slice(-2), 面板: api.panels.map((panel) => panel.id) }, null, 1)
})()
