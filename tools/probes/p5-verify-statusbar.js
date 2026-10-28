// 验证：状态栏自定义（隐藏「表」→ 状态条上没有它；刷新后仍然没有）
(async () => {
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
  const terms = () => Array.from(document.querySelectorAll('.status__row')).map((n) => (n.textContent ?? '').trim().slice(0, 12))
  const out = { 初始状态条: terms() }

  // 打开设置 → 状态栏
  Array.from(document.querySelectorAll('.status__reload')).find((b) => (b.textContent ?? '').trim() === '设置')?.click()
  await sleep(1200)
  const dialog = document.querySelector('dialog[aria-label="设置"]')
  Array.from(dialog?.querySelectorAll('.settings__item') ?? []).find((b) => (b.textContent ?? '').includes('状态栏'))?.click()
  await sleep(900)

  const rows = Array.from(dialog?.querySelectorAll('.statusbarSettings__row') ?? [])
  out.设置项数 = rows.length
  out.设置项 = rows.map((r) => r.textContent?.replace(/\s+/g, ' ').trim())

  // 取消勾选「表」
  const tableRow = rows.find((r) => (r.textContent ?? '').trim().startsWith('表'))
  const checkbox = tableRow?.querySelector('input[type=checkbox]')
  checkbox?.click()
  await sleep(800)
  out.取消勾选后设置项 = Array.from(dialog?.querySelectorAll('.statusbarSettings__row') ?? []).map((r) =>
    r.textContent?.replace(/\s+/g, ' ').trim(),
  )

  // 关设置，看状态条
  dialog?.querySelector(':scope > .editor__actions .editor__button')?.click()
  await sleep(700)
  out.关闭后状态条 = terms()

  // 重载页面，验证持久化
  return JSON.stringify(out, null, 1)
})()
