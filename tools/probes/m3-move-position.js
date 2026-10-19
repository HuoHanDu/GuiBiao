// 开发期探针：把 moveTo 的五个 position 逐个试一遍，看布局树到底怎么变（用证据定映射）
(async () => {
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
  const outline = (node, depth = 0) => {
    if (!node) return []
    const pad = '  '.repeat(depth)
    if (node.type === 'leaf') {
      return [`${pad}leaf size=${Math.round(node.size)} views=[${(node.data?.views ?? []).join(',')}]`]
    }
    const lines = [`${pad}branch size=${Math.round(node.size)}`]
    for (const child of node.data ?? []) lines.push(...outline(child, depth + 1))
    return lines
  }
  const api = window.__gbApi
  const results = []

  for (const position of ['bottom', 'top', 'left', 'right', 'center']) {
    const moving = api.getPanel('agenda')
    const reference = api.getPanel('today')
    if (!moving || !reference) {
      results.push({ position, error: '格子不在（agenda/today）' })
      continue
    }
    moving.api.moveTo({ group: reference.group, position })
    await sleep(700)
    results.push({ position, tree: outline(api.toJSON().grid.root) })
  }

  return JSON.stringify(results, null, 1)
})()
