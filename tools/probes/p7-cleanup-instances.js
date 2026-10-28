// 清掉测试多放的实例：只留一份北京时间、一份待办
(async () => {
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
  const tabs = () => Array.from(document.querySelectorAll('.dv-tab'))
  const names = () => tabs().map((n) => (n.textContent ?? '').trim())

  // 关掉多余的两份「北京时间」（保留第一份）
  for (let round = 0; round < 2; round += 1) {
    const clocks = tabs().filter((n) => (n.textContent ?? '').trim() === '北京时间')
    if (clocks.length <= 1) break
    const victim = clocks[clocks.length - 1]
    victim.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }))
    await sleep(150)
    const close = victim.querySelector('.dv-tab__close, .default-tab-action, [class*="close"]')
    close?.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    await sleep(600)
  }

  return JSON.stringify({ 现在标签: names() })
})()
