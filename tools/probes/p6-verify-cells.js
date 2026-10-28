// 验证：加一个「磁盘剩余」和「采集结果」格子，看状态条
(async () => {
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
  const rows = () => Array.from(document.querySelectorAll('.status__row')).map((n) => (n.textContent ?? '').replace(/\s+/g, ' ').trim())
  const out = {}

  Array.from(document.querySelectorAll('.status__reload')).find((b) => (b.textContent ?? '').trim() === '设置')?.click()
  await sleep(1300)
  const dialog = document.querySelector('dialog[aria-label="设置"]')
  Array.from(dialog?.querySelectorAll('.settings__item') ?? []).find((b) => (b.textContent ?? '').includes('状态栏'))?.click()
  await sleep(1000)

  out.系统指标按钮 = Array.from(dialog?.querySelectorAll('.customStatus__addButton') ?? []).map((b) => (b.textContent ?? '').trim())
  out.采集来源按钮 = Array.from(dialog?.querySelectorAll('.customStatus__addButton') ?? [])
    .map((b) => (b.textContent ?? '').trim())
    .filter((text) => text.startsWith('＋ vk-') || text.startsWith('＋ plan') || text.startsWith('＋ ai'))

  Array.from(dialog?.querySelectorAll('.customStatus__addButton') ?? []).find((b) => (b.textContent ?? '').includes('磁盘'))?.click()
  await sleep(400)
  Array.from(dialog?.querySelectorAll('.customStatus__addButton') ?? []).find((b) => (b.textContent ?? '').includes('vk-tasks'))?.click()
  await sleep(600)

  dialog?.querySelector(':scope > .editor__actions .editor__button')?.click()
  await sleep(2500)
  out.关闭设置后 = rows()
  return JSON.stringify(out, null, 1)
})()
