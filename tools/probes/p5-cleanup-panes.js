// 清理：删欢迎种子卡 + 关掉四个占位格子，只留两张真卡
(async () => {
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
  const invoke = window.__TAURI_INTERNALS__.invoke.bind(window.__TAURI_INTERNALS__)
  const token = window.__GB_TOKEN__
  const out = {}

  const all = (await invoke('load_definitions', { token })).map((raw) => JSON.parse(raw))
  out.全部定义 = all.map((item) => `${item.id}:${item.title}`)
  const seed = all.filter((item) => item.id === 'sandbox-welcome')
  for (const item of seed) await invoke('delete_definition', { token, id: item.id })
  out.删掉的种子 = seed.map((item) => item.id)

  // 关掉占位格子与欢迎卡：找标签页上的关闭按钮
  const targets = ['今天', '看板', '清单', '功能 · AI', '欢迎']
  for (const name of targets) {
    const tab = Array.from(document.querySelectorAll('.dv-tab')).find(
      (node) => (node.textContent ?? '').trim() === name,
    )
    if (tab === undefined) continue
    tab.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }))
    await sleep(150)
    const close = tab.querySelector('.dv-tab__close, .default-tab-action, [class*="close"]')
    close?.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    await sleep(500)
  }

  await sleep(800)
  out.标签 = Array.from(document.querySelectorAll('.dv-tab')).map((node) => node.textContent?.trim())
  out.卡片尺寸 = Array.from(document.querySelectorAll('iframe.sandbox__frame')).map((frame) => {
    const rect = frame.getBoundingClientRect()
    return `${Math.round(rect.width)}x${Math.round(rect.height)}`
  })
  return JSON.stringify(out, null, 1)
})()
