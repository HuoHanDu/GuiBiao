// 开发期探针（在**独立实例**上跑）：把所有标签页关光，然后点左栏四项，看能不能把格子建回来。
(async () => {
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
  const api = window.__gbApi
  if (!api) return { error: '没有 __gbApi（不是 dev 构建？）' }

  const before = { panels: api.panels.length, ids: api.panels.map((p) => p.id) }

  // 全部关掉（close 会改动集合，所以先复制一份）
  for (const panel of [...api.panels]) {
    try {
      panel.api.close()
    } catch (error) {
      // 关到最后一个时 dockview 可能抛，记下来别中断
      console.warn('close 失败', panel.id, error)
    }
  }
  await sleep(600)
  const afterClose = { panels: api.panels.length, ids: api.panels.map((p) => p.id) }

  // 点左栏四项（aria-label 匹配）
  const clicks = []
  for (const label of ['今天', '看板', '清单', '功能 · AI']) {
    const button = Array.from(document.querySelectorAll('.rail__item')).find(
      (node) => node.getAttribute('aria-label') === label,
    )
    if (!button) {
      clicks.push({ label, found: false })
      continue
    }
    button.click()
    await sleep(500)
    clicks.push({ label, found: true, panels: api.panels.map((p) => p.id) })
  }

  return {
    before,
    afterClose,
    clicks,
    final: { panels: api.panels.length, ids: api.panels.map((p) => p.id) },
    active: api.activePanel?.id ?? null,
    titlebarRailButton: document.querySelectorAll('.rail__toggle').length,
  }
})()
