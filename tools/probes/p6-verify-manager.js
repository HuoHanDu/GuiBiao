// 验证：采集器的「编辑 / 看返回」，以及状态条格子的表达式
(async () => {
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
  const out = {}

  // 打开 设置 → 采集器
  Array.from(document.querySelectorAll('.status__reload')).find((b) => (b.textContent ?? '').trim() === '设置')?.click()
  await sleep(1300)
  const dialog = document.querySelector('dialog[aria-label="设置"]')
  Array.from(dialog?.querySelectorAll('.settings__item') ?? []).find((b) => (b.textContent ?? '').includes('采集器'))?.click()
  await sleep(1200)

  const rows = Array.from(dialog?.querySelectorAll('.collector__row') ?? [])
  out.计划数 = rows.length
  out.行内按钮 = rows[0] ? Array.from(rows[0].querySelectorAll('.collector__actions .editor__button')).map((b) => (b.textContent ?? '').trim()) : []

  // 点「看返回」
  Array.from(rows[0]?.querySelectorAll('.editor__button') ?? []).find((b) => (b.textContent ?? '').includes('看返回'))?.click()
  await sleep(1800)
  const preview = dialog?.querySelector('.collector__preview')
  out.预览出现 = preview !== null
  out.预览内容前80 = preview?.querySelector('.collector__payload')?.textContent?.slice(0, 80) ?? null

  // 点「编辑」→ 表单应被填上
  Array.from(rows[0]?.querySelectorAll('.editor__button') ?? []).find((b) => (b.textContent ?? '').trim() === '编辑')?.click()
  await sleep(900)
  out.编辑态标题 = Array.from(dialog?.querySelectorAll('.chooser__section') ?? []).map((n) => (n.textContent ?? '').trim()).slice(0, 3)
  out.表单名字 = dialog?.querySelector('#collector-name')?.value ?? null
  out.有取消编辑 = Array.from(dialog?.querySelectorAll('.editor__button') ?? []).some((b) => (b.textContent ?? '').includes('取消编辑'))

  // 再验证状态条表达式：给「CPU」格子加 expr
  Array.from(dialog?.querySelectorAll('.settings__item') ?? []).find((b) => (b.textContent ?? '').includes('状态栏'))?.click()
  await sleep(1000)
  const exprInputs = Array.from(dialog?.querySelectorAll('.customStatus__exprInput') ?? [])
  out.表达式输入框数 = exprInputs.length
  if (exprInputs.length > 0) {
    const input = exprInputs[0]
    const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
    setter.call(input, 'cpu > 1')
    input.dispatchEvent(new Event('input', { bubbles: true }))
    await sleep(800)
  }

  dialog?.querySelector(':scope > .editor__actions .editor__button')?.click()
  await sleep(2500)
  out.状态条 = Array.from(document.querySelectorAll('.status__row')).map((n) => (n.textContent ?? '').replace(/\s+/g, ' ').trim())
  return JSON.stringify(out, null, 1)
})()
