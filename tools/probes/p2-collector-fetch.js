// 验收 P2 第二步：采集器经内核抓网络（白名单内通、白名单外拒），并把结果写库
(async () => {
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
  const shell = await import('/src/shell/tauri.ts')
  const api = window.__gbApi
  const reload = () =>
    Array.from(document.querySelectorAll('button')).find((node) =>
      (node.textContent ?? '').includes('重新读一次'),
    )

  const html = [
    '<p id="out">抓取中…</p>',
    '<script>',
    '  var lines = []',
    '  function note(text) { lines.push(text); document.getElementById("out").textContent = lines.join("\\n") }',
    '  async function main() {',
    '    // ① 白名单内的主机：应该成功',
    '    try {',
    '      var result = await gbFetch("https://api.github.com/zen")',
    '      note("白名单内 → status=" + result.status + " 文本长度=" + result.text.length)',
    '      var written = await gbWrite("github-zen", [{ zen: result.text, status: result.status }])',
    '      note("写入 → " + written + " 行")',
    '    } catch (error) { note("白名单内 → 失败：" + error.message) }',
    '',
    '    // ② 白名单外的主机：应该被拒',
    '    try {',
    '      await gbFetch("https://example.com/")',
    '      note("白名单外 → 没被拒（不对）")',
    '    } catch (error) { note("白名单外 → " + error.message) }',
    '',
    '    parent.postMessage({ type: "gb:probe", lines: lines }, "*")',
    '  }',
    '  main()',
    '</' + 'script>',
  ].join('\n')

  const seen = []
  window.addEventListener('message', (event) => {
    if (event.data && event.data.type === 'gb:probe') seen.push(event.data.lines)
  })

  await shell.writeStoredDefinition(
    JSON.stringify({
      id: 'demo-collector-net',
      type: 'sandbox',
      title: '联网采集演示',
      version: 1,
      props: {
        title: '联网采集演示',
        role: 'collector',
        allowHosts: ['api.github.com'],
        html,
      },
      data: [],
    }),
  )
  reload()?.click()
  await sleep(900)
  if (!api.getPanel('demo-collector-net')) {
    api.addPanel({ id: 'demo-collector-net', component: 'sandbox', title: '联网采集演示' })
  }
  api.getPanel('demo-collector-net')?.api.setActive()
  await sleep(9000)

  const stored = await shell.queryRows({ table: 'collector_row', filter: 'all', limit: 20 })
  return JSON.stringify(
    { 沙箱自报: seen[0] ?? null, 库里采集行数: stored.rows.length, 最近两行: stored.rows.slice(-2) },
    null,
    1,
  )
})()
