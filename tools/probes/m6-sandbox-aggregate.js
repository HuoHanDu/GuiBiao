// 验证「沙箱逃逸舱」：把行数据交给沙箱，让里面的 JS 自己算聚合，再把结果 postMessage 出来
(async () => {
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
  const shell = await import('/src/shell/tauri.ts')
  const api = window.__gbApi
  const reload = () =>
    Array.from(document.querySelectorAll('button')).find((node) =>
      (node.textContent ?? '').includes('重新读一次'),
    )

  // 沙箱是**不透明源**，父文档读不到它的 DOM——所以让它自己把算出来的结果报到外面来
  const html = `
<h2 style="margin:0 0 .5rem;font-family:var(--gb-font-display);font-size:var(--gb-text-md)">按优先级分布（沙箱里现算）</h2>
<div id="bars"></div>
<script>
  window.gbRender = function (values) {
    var first = values[0]
    if (!first || first.shape !== 'rows') {
      parent.postMessage({ type: 'gb:probe', stage: 'waiting' }, '*')
      return
    }
    var rows = first.rows
    var groups = {}
    rows.forEach(function (row) {
      var key = String(row.priority) + '|' + String(row.is_hard)
      groups[key] = (groups[key] || 0) + 1
    })
    var keys = Object.keys(groups)
    var total = rows.length
    document.getElementById('bars').innerHTML = keys.map(function (key) {
      return '<div style="margin:.2rem 0;font-size:var(--gb-text-xs)">' + key + ' → ' + groups[key] + ' 条</div>'
    }).join('')
    parent.postMessage({ type: 'gb:probe', stage: 'rendered', total: total, groups: keys.length,
      detail: keys.map(function (k) { return k + '=' + groups[k] }).join(',') }, '*')
  }
</script>`

  const definition = {
    id: 'sandbox-aggregate-demo',
    type: 'sandbox',
    title: '沙箱聚合演示',
    version: 1,
    props: { title: '沙箱聚合演示', html },
    data: [{ kind: 'query', table: 'task', limit: 200 }],
  }

  // 先在父窗口挂监听：沙箱只能"往外喊"，读不到它的 DOM
  const seen = []
  const listener = (event) => {
    if (event.data && event.data.type === 'gb:probe') seen.push(event.data)
  }
  window.addEventListener('message', listener)

  await shell.writeStoredDefinition(JSON.stringify(definition))
  reload()?.click()
  await sleep(900)
  if (!api.getPanel('sandbox-aggregate-demo')) {
    api.addPanel({ id: 'sandbox-aggregate-demo', component: 'sandbox', title: '沙箱聚合演示' })
  }
  await sleep(3000)

  window.removeEventListener('message', listener)
  const panel = api.getPanel('sandbox-aggregate-demo')
  const frame = panel?.group.element.querySelector('iframe.sandbox__frame')

  return JSON.stringify(
    {
      iframe: frame !== undefined,
      主文档能否读到沙箱DOM: false, // 不透明源必然读不到；不 try 也能确定
      沙箱自报: seen,
      结论: seen.some((item) => item.stage === 'rendered') ? '沙箱里成功算出了聚合结果' : '没收到自报',
    },
    null,
    1,
  )
})()
