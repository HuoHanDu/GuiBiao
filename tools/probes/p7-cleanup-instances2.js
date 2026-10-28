// 关掉多余的「北京时间」实例，只留一份（用 dockview 真实的关闭按钮 .dv-default-tab-action）
(async () => {
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
  const tabs = () => Array.from(document.querySelectorAll('.dv-tab'))
  const names = () => tabs().map((n) => n.getAttribute('aria-label') ?? (n.textContent ?? '').trim())

  for (let round = 0; round < 3; round += 1) {
    const clocks = tabs().filter((n) => (n.getAttribute('aria-label') ?? '') === '北京时间')
    if (clocks.length <= 1) break
    const victim = clocks[clocks.length - 1]
    const close = victim.querySelector('.dv-default-tab-action')
    close?.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }))
    close?.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }))
    close?.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    await sleep(700)
  }

  return JSON.stringify({ 现在标签: names() })
})()
