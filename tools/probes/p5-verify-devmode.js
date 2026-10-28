// 验证开发者模式：默认只显示「同步」；打开开发者模式后可勾出其他格子
(async () => {
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
  const terms = () => Array.from(document.querySelectorAll('.status__row')).map((n) => (n.textContent ?? '').trim().slice(0, 10))
  const out = { 默认状态条: terms() }

  Array.from(document.querySelectorAll('.status__reload')).find((b) => (b.textContent ?? '').trim() === '设置')?.click()
  await sleep(1200)
  const dialog = document.querySelector('dialog[aria-label="设置"]')
  Array.from(dialog?.querySelectorAll('.settings__item') ?? []).find((b) => (b.textContent ?? '').includes('状态栏'))?.click()
  await sleep(900)

  out.开关关着_可选项 = Array.from(dialog?.querySelectorAll('.statusbarSettings__row') ?? []).map((r) =>
    r.textContent?.replace(/\s+/g, ' ').trim(),
  )

  // 打开开发者模式
  const toggle = dialog?.querySelector('.statusbarSettings__devToggle input[type=checkbox]')
  toggle?.click()
  await sleep(700)
  out.开关打开_可选项 = Array.from(dialog?.querySelectorAll('.statusbarSettings__row') ?? []).map((r) =>
    r.textContent?.replace(/\s+/g, ' ').trim(),
  )

  // 勾上「采集」
  const collectRow = Array.from(dialog?.querySelectorAll('.statusbarSettings__row') ?? []).find((r) =>
    (r.textContent ?? '').includes('采集'),
  )
  collectRow?.querySelector('input[type=checkbox]')?.click()
  await sleep(700)

  dialog?.querySelector(':scope > .editor__actions .editor__button')?.click()
  await sleep(800)
  out.关设置后状态条 = terms()
  return JSON.stringify(out, null, 1)
})()
