// 开发期探针（M6′ P2b）：在编辑器里拖一块，验吸附与保存
(async () => {
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
  const out = {}
  const dialog = document.querySelector('dialog[aria-label="复合卡片编辑器"]')
  if (!dialog) return JSON.stringify({ error: '编辑器没打开' })

  const canvas = dialog.querySelector('.stacked__canvas')
  const cells = Array.from(dialog.querySelectorAll('.stacked__cell'))
  const cell = cells[cells.length - 1] // 最上面那块
  const before = cell.getAttribute('style')
  const rect = cell.getBoundingClientRect()

  // 按下 → 移动（横向约 8%，纵向约 6%）→ 松开
  cell.dispatchEvent(
    new PointerEvent('pointerdown', {
      bubbles: true,
      cancelable: true,
      clientX: Math.round(rect.x + rect.width / 2),
      clientY: Math.round(rect.y + rect.height / 2),
      pointerId: 1,
    }),
  )
  await sleep(120)

  const startX = Math.round(rect.x + rect.width / 2)
  const startY = Math.round(rect.y + rect.height / 2)
  const canvasRect = canvas.getBoundingClientRect()
  let guideSeen = false
  for (let step = 1; step <= 8; step += 1) {
    window.dispatchEvent(
      new PointerEvent('pointermove', {
        bubbles: true,
        clientX: startX + Math.round((canvasRect.width * 0.08 * step) / 8),
        clientY: startY + Math.round((canvasRect.height * 0.06 * step) / 8),
        pointerId: 1,
      }),
    )
    await sleep(40)
    if (dialog.querySelector('.stacked__guide')) guideSeen = true
  }
  window.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, pointerId: 1 }))
  await sleep(300)

  out.before = before
  out.after = cell.getAttribute('style')
  out.guideSeen = guideSeen
  out.selected = cell.hasAttribute('data-selected')

  // 图层顺序 / 加一块
  const layersBefore = dialog.querySelectorAll('.stacked__layer').length
  const addButton = Array.from(dialog.querySelectorAll('button')).find((b) =>
    (b.textContent ?? '').includes('加一块'),
  )
  addButton?.click()
  await sleep(400)
  out.layers = { before: layersBefore, after: dialog.querySelectorAll('.stacked__layer').length }

  // 保存
  const save = Array.from(dialog.querySelectorAll('button')).find((b) =>
    (b.textContent ?? '').includes('保存这'),
  )
  out.saveLabel = save?.textContent?.trim()
  save?.click()
  await sleep(1200)
  out.dialogClosed = document.querySelector('dialog[aria-label="复合卡片编辑器"]') === null
  return JSON.stringify(out, null, 1)
})()
