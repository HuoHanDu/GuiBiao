// 开发期探针：给出一次"OS 级真实鼠标拖拽"的坐标（CSS 像素）与当前布局树。
// 给 tools/os-drag.ps1 用：它按窗口物理宽 / CSS 宽算出缩放，再把 CSS 坐标换成屏幕坐标。
(async () => {
  const api = window.__gbApi
  const outline = (node, depth = 0) => {
    if (!node) return []
    const pad = '  '.repeat(depth)
    if (node.type === 'leaf') {
      return [`${pad}leaf size=${node.size} views=[${(node.data?.views ?? []).join(',')}]`]
    }
    const lines = [`${pad}branch size=${node.size}`]
    for (const child of node.data ?? []) lines.push(...outline(child, depth + 1))
    return lines
  }

  const tab = Array.from(document.querySelectorAll('.dv-tab')).find((node) =>
    (node.textContent ?? '').includes('进度'),
  )
  const onto = Array.from(document.querySelectorAll('.dv-tab')).find((node) =>
    (node.textContent ?? '').includes('功能'),
  )
  if (!tab || !onto) return { error: '找不到标签', tabs: Array.from(document.querySelectorAll('.dv-tab')).map((n) => n.textContent) }

  const tabRect = tab.getBoundingClientRect()
  const groupRect = onto.closest('.dv-groupview').getBoundingClientRect()

  return {
    from: [Math.round(tabRect.left + tabRect.width / 2), Math.round(tabRect.top + tabRect.height / 2)],
    // 落到右栏的**中间**（中心投放 = 并进那一组的标签堆）
    to: [
      Math.round(groupRect.left + groupRect.width / 2),
      Math.round(groupRect.top + groupRect.height / 2),
    ],
    css: [document.documentElement.clientWidth, document.documentElement.clientHeight],
    tree: outline(api.toJSON().grid.root),
  }
})()
