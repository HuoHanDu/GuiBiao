// 验证「同一张卡放多份」：从底部卡片库连放两次「北京时间」
(async () => {
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
  const out = {}
  const tabs = () => Array.from(document.querySelectorAll('.dv-tab')).map((n) => (n.textContent ?? '').trim())
  out.放之前 = tabs()

  // 打开底部卡片库
  Array.from(document.querySelectorAll('.status__reload')).find((b) => (b.textContent ?? '').trim() === '卡片库')?.click()
  await sleep(900)
  const shelf = document.querySelector('.shelf')
  out.库里的卡 = Array.from(shelf?.querySelectorAll('.shelf__row') ?? []).map((n) => (n.textContent ?? '').replace(/\s+/g, ' ').trim())

  // 点两次「北京时间」（每次应该多一份）
  for (let i = 0; i < 2; i += 1) {
    const row = Array.from(document.querySelectorAll('.shelf__row')).find((n) => (n.textContent ?? '').includes('北京时间'))
    row?.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    await sleep(900)
    // 每次点完库会关掉，需要重新打开
    if (document.querySelector('.shelf') === null) {
      Array.from(document.querySelectorAll('.status__reload')).find((b) => (b.textContent ?? '').trim() === '卡片库')?.click()
      await sleep(700)
    }
  }

  out.放之后 = tabs()
  out.面板id = Array.from(document.querySelectorAll('.dv-tab')).map((n) => n.getAttribute('data-panel-id') ?? n.title ?? '')
  out.时钟卡片数 = Array.from(document.querySelectorAll('iframe.sandbox__frame')).filter((frame) =>
    (frame.getAttribute('srcdoc') ?? '').includes('北京时间'),
  ).length
  return JSON.stringify(out, null, 1)
})()
