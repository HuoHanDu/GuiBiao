// 开发期探针：M1′ 验收 —— 把 8 种卡片逐个激活，记录它们有没有渲染成功 / 有没有错误态。
(async () => {
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
  const api = window.__gbApi
  if (!api) return JSON.stringify({ error: '没有 __gbApi 钩子（页面可能不是 dev 构建）' })

  const types = ['metric', 'progress', 'countdown', 'list', 'table', 'calendar', 'text', 'button']
  const panels = api.panels.map((panel) => panel.id)

  const results = []
  for (const type of types) {
    const id = panels.find((candidate) => candidate === type || candidate.startsWith(`${type}-`))
    if (!id) {
      results.push({ type, ok: false, reason: '没有这个类型的卡片' })
      continue
    }
    api.getPanel(id)?.api.setActive()
    await sleep(700)
    const card = document.querySelector('.card')
    const errorState = document.querySelector('.card--quiet[data-state="error"]')
    results.push({
      type,
      id,
      ok: card !== null && errorState === null,
      error: errorState?.textContent?.replace(/\s+/g, ' ').slice(0, 80) ?? null,
      sample: card?.textContent?.replace(/\s+/g, ' ').slice(0, 70) ?? null,
    })
  }

  return JSON.stringify({ panels: panels.length, results }, null, 1)
})()
