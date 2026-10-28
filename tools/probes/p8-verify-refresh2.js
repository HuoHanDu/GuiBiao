// 验证：点状态条「刷新」后，自取数的卡片会重新 gbQuery
(async () => {
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
  const out = {}

  let queries = 0
  const listener = (event) => {
    const data = event.data
    if (data !== null && typeof data === 'object' && data.type === 'gb:query') queries += 1
  }
  window.addEventListener('message', listener)

  await sleep(500)
  out.等半秒内收到 = queries

  const button = Array.from(document.querySelectorAll('.status__reload')).find(
    (node) => (node.textContent ?? '').trim() === '刷新',
  )
  out.找到刷新按钮 = button !== undefined
  const before = queries
  button?.dispatchEvent(new MouseEvent('click', { bubbles: true }))
  await sleep(2500)
  out.刷新后新增的查询数 = queries - before

  const supports = Array.from(document.querySelectorAll('iframe.sandbox__frame')).some((frame) =>
    (frame.getAttribute('srcdoc') ?? '').includes('gbOnRefresh'),
  )
  out.运行时支持刷新回调 = supports

  window.removeEventListener('message', listener)
  return JSON.stringify(out, null, 1)
})()
