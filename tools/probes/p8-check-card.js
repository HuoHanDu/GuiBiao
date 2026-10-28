// 验证卡片（改完之后）用真实数据渲染出什么
(() => {
  const frames = Array.from(document.querySelectorAll('iframe.sandbox__frame'))
  const card = frames.find((frame) => (frame.getAttribute('srcdoc') ?? '').includes('待办 · Vikunja'))
  const src = card?.getAttribute('srcdoc') ?? ''
  return JSON.stringify({
    找到卡片: card !== undefined,
    有自动刷新: src.includes('setInterval(load'),
    有更新于: src.includes('id="updated"'),
    有日期列: src.includes('class="date"'),
    长度: src.length,
  })
})()
