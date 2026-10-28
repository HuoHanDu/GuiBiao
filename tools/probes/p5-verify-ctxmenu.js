// 验证：卡片内右键已被拦截（检查注入文档里有没有 contextmenu 处理）
(() => {
  const frames = Array.from(document.querySelectorAll('iframe.sandbox__frame')).map(
    (node) => node.getAttribute('srcdoc') ?? '',
  )
  return JSON.stringify({
    卡片数: frames.length,
    每张卡都拦右键: frames.length > 0 && frames.every((html) => html.includes("addEventListener('contextmenu'")),
    标签: Array.from(document.querySelectorAll('.dv-tab')).map((node) => node.textContent?.trim()),
  })
})()
