// 开发期探针：在工作台里放一张"自己写的 HTML"沙箱卡片（M4′ 的可见成果）
(async () => {
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
  const shell = await import('/src/shell/tauri.ts')
  const api = window.__gbApi
  const reload = () =>
    Array.from(document.querySelectorAll('button')).find((node) =>
      (node.textContent ?? '').includes('重新读一次'),
    )

  const PANEL_ID = 'sandbox-demo'

  const html = `<div class="wrap">
  <p class="kicker">沙箱组件 · 你自己写的 HTML</p>
  <p class="big"><span id="n">—</span><span class="unit">条</span></p>
  <p class="hint">库里现有的待办数。这些数字由外壳推进来——沙箱自己读不到库。</p>
</div>
<script>
function gbRender(values) {
  var first = values && values[0]
  document.getElementById('n').textContent =
    first && first.shape === 'number' ? String(first.value) : '—'
}
<\/script>`

  const css = `.wrap { display: flex; flex-direction: column; gap: 0.25rem; }
.kicker { margin: 0; font-size: 0.6875rem; letter-spacing: 0.08em; color: var(--gb-ink-soft); }
.big { margin: 0; font-family: var(--gb-font-display); font-size: 2.25rem; font-weight: 600; line-height: 1.1; }
.unit { margin-inline-start: 0.25rem; font-size: 0.875rem; color: var(--gb-ink-soft); }
.hint { margin: 0; max-inline-size: 28ch; font-size: 0.75rem; color: var(--gb-ink-soft); }`

  await shell.writeStoredDefinition(
    JSON.stringify({
      id: PANEL_ID,
      type: 'sandbox',
      title: '沙箱演示',
      props: { html, css },
      data: [{ kind: 'count', table: 'task' }],
      version: 1,
    }),
  )
  reload()?.click()
  await sleep(900)

  if (!api.getPanel(PANEL_ID)) {
    api.addPanel({ id: PANEL_ID, component: 'sandbox', title: '沙箱演示' })
  }
  await sleep(2200)

  const panel = api.getPanel(PANEL_ID)
  const frame = panel?.group.element.querySelector('iframe.sandbox__frame')
  return JSON.stringify({
    panelExists: !!panel,
    sandboxAttr: frame?.getAttribute('sandbox') ?? null,
    title: panel?.title,
  })
})()
