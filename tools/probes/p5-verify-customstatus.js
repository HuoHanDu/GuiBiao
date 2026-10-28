// 验证自定义格子：在设置里点「＋ CPU 占用」，关掉设置后状态条应出现并跳动
(async () => {
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
  const rows = () => Array.from(document.querySelectorAll('.status__row')).map((n) => (n.textContent ?? '').replace(/\s+/g, ' ').trim())
  const out = {}

  Array.from(document.querySelectorAll('.status__reload')).find((b) => (b.textContent ?? '').trim() === '设置')?.click()
  await sleep(1300)
  const dialog = document.querySelector('dialog[aria-label="设置"]')
  Array.from(dialog?.querySelectorAll('.settings__item') ?? []).find((b) => (b.textContent ?? '').includes('状态栏'))?.click()
  await sleep(900)

  out.有编辑器 = dialog?.querySelector('.customStatus') !== null
  out.可添加的指标 = Array.from(dialog?.querySelectorAll('.customStatus__addButton') ?? []).map((b) => (b.textContent ?? '').trim())

  // 加一个 CPU + 一个网速
  Array.from(dialog?.querySelectorAll('.customStatus__addButton') ?? []).find((b) => (b.textContent ?? '').includes('CPU'))?.click()
  await sleep(500)
  Array.from(dialog?.querySelectorAll('.customStatus__addButton') ?? []).find((b) => (b.textContent ?? '').includes('下行'))?.click()
  await sleep(600)
  out.已添加 = Array.from(dialog?.querySelectorAll('.customStatus__row') ?? []).map((r) => r.textContent?.replace(/\s+/g, ' ').trim())

  dialog?.querySelector(':scope > .editor__actions .editor__button')?.click()
  await sleep(1000)
  out.第一次读数 = rows()
  await sleep(2600)
  out.两秒半后 = rows()

  return JSON.stringify(out, null, 1)
})()
