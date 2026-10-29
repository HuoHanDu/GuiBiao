// 把「订阅额度」卡片从底部卡片库放进工作台
(async () => {
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
  const openShelf = () =>
    Array.from(document.querySelectorAll('.status__reload')).find((node) => (node.textContent ?? '').trim() === '卡片库')?.click()

  openShelf()
  await sleep(900)
  const row = Array.from(document.querySelectorAll('.shelf__row')).find((node) =>
    (node.textContent ?? '').includes('订阅额度'),
  )
  const found = row !== undefined
  row?.dispatchEvent(new MouseEvent('click', { bubbles: true }))
  await sleep(1500)

  return JSON.stringify({
    库里有这张卡: found,
    标签: Array.from(document.querySelectorAll('.dv-tab')).map((node) => node.textContent?.trim()),
  }, null, 1)
})()
