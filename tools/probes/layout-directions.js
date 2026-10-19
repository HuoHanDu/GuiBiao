// 开发期探针：用**真实几何**（不是布局树）判断"关掉再加回来"到底把格子放到了参考格的哪一边。
(async () => {
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
  const api = window.__gbApi

  const rectOf = (id) => {
    const panel = api.getPanel(id)
    if (!panel) return null
    const rect = panel.group.element.getBoundingClientRect()
    return { x: rect.x, y: rect.y, w: rect.width, h: rect.height }
  }

  /** 两个矩形的关系（用中心点 + 重叠判断，比 size 可靠）。 */
  /** 严格判定：两块的矩形是否不相交（不相交才算真的"在某一侧"）。 */
  const relation = (a, b) => {
    if (!a || !b) return 'missing'
    const eps = 2
    if (a.x >= b.x + b.w - eps) return 'right（右边一列）'
    if (a.x + a.w <= b.x + eps) return 'left（左边一列）'
    if (a.y >= b.y + b.h - eps) return 'below（下面一行）'
    if (a.y + a.h <= b.y + eps) return 'above（上面一行）'
    return 'overlap（同一格/叠在一起）'
  }

  const results = []
  for (const direction of ['left', 'right', 'above', 'below', 'within']) {
    // 每一轮都从"清单已关闭"的状态开始，保证测的是同一条路
    api.getPanel('agenda')?.api.close()
    await sleep(400)

    const reference = api.getPanel('today')
    if (!reference) {
      results.push({ direction, error: '没有「今天」这个格子' })
      continue
    }
    const referenceRect = rectOf('today')

    api.addPanel({
      id: 'agenda',
      component: 'pane',
      title: '清单',
      params: { title: '清单', note: '' },
      position: { referenceGroup: reference.group, direction },
    })
    await sleep(600)

    results.push({
      direction,
      relation: relation(rectOf('agenda'), rectOf('today')),
      agenda: rectOf('agenda'),
      today: rectOf('today'),
    })
  }

  return JSON.stringify(results, null, 1)
})()
