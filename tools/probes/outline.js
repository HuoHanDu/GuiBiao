// 布局树的文字轮廓（工具脚本共用：页面里跑，返回字符串数组）。
// leaf 的 views 在 node.data.views 里（dockview 的序列化格式）。
(() => {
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
  return outline(window.__gbApi?.toJSON().grid.root)
})()
