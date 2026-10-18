// 开发期探针：自己造一条 → 改它（行内 ✎）→ 删它（行内 ✕，带确认）。
// 不碰库里已有的数据：探针会清理自己造的那条。
(async () => {
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
  const api = window.__gbApi
  const listPanel = api.panels.map((panel) => panel.id).find((id) => id.startsWith('list-'))
  api.getPanel(listPanel)?.api.setActive()
  await sleep(1000)

  const rowTitles = () =>
    Array.from(document.querySelectorAll('.list__title')).map((node) => node.textContent)
  const findRow = (needle) =>
    Array.from(document.querySelectorAll('.list__row')).find((row) =>
      row.querySelector('.list__title')?.textContent?.includes(needle),
    )
  const setValue = (element, value) => {
    const proto = element.tagName === 'TEXTAREA' ? window.HTMLTextAreaElement : window.HTMLInputElement
    const setter = Object.getOwnPropertyDescriptor(proto.prototype, 'value').set
    setter.call(element, value)
    element.dispatchEvent(new Event('input', { bubbles: true }))
  }

  const before = rowTitles()
  const probeTitle = '探针：改删用（会自动删掉）'

  // ── 0) 先造一条（走「＋ 待办」）──
  const composerButton = Array.from(document.querySelectorAll('.app__action')).find((button) =>
    button.textContent.includes('＋ 待办'),
  )
  composerButton.click()
  await sleep(900)
  const createDialog = Array.from(document.querySelectorAll('dialog')).find(
    (dialog) => dialog.getAttribute('aria-label') === '加一条待办',
  )
  setValue(createDialog.querySelector('#task-title'), probeTitle)
  await sleep(250)
  Array.from(createDialog.querySelectorAll('.editor__button'))
    .find((button) => button.textContent.includes('加进去'))
    .click()
  await sleep(1500)
  const afterCreate = rowTitles()

  // ── 1) 改：点这一行的 ✎ ──
  const row = findRow('探针：改删用')
  if (!row) return JSON.stringify({ error: '造完找不到那一行', afterCreate })
  row.querySelectorAll('.list__action')[0].click()
  await sleep(900)

  const editDialog = Array.from(document.querySelectorAll('dialog')).find(
    (dialog) => dialog.getAttribute('aria-label') === '改这条待办',
  )
  const prefilled = {
    open: editDialog?.open ?? null,
    title: editDialog?.querySelector('#task-title')?.value ?? null,
    due: editDialog?.querySelector('#task-due')?.value ?? null,
  }

  setValue(editDialog.querySelector('#task-title'), '探针：改过之后')
  setValue(editDialog.querySelector('#task-due'), '2026-11-11')
  await sleep(300)
  Array.from(editDialog.querySelectorAll('.editor__button'))
    .find((button) => button.textContent.includes('存回去'))
    .click()
  await sleep(1500)
  const afterEdit = rowTitles()

  // ── 2) 删：点改完那一行的 ✕（要过确认框）──
  const editedRow = findRow('探针：改过之后')
  if (!editedRow) return JSON.stringify({ error: '改完找不到那一行', prefilled, afterEdit })
  editedRow.querySelectorAll('.list__action')[1].click()
  await sleep(900)

  const deleteDialog = Array.from(document.querySelectorAll('dialog')).find(
    (dialog) => dialog.getAttribute('aria-label') === '删这条待办',
  )
  const confirmText = deleteDialog?.textContent?.replace(/\s+/g, ' ').trim() ?? null
  Array.from(deleteDialog.querySelectorAll('.editor__button'))
    .find((button) => button.textContent.includes('删掉'))
    .click()
  await sleep(1500)

  return JSON.stringify(
    {
      listPanel,
      before,
      afterCreate,
      prefilled,
      afterEdit,
      confirmText,
      afterDelete: rowTitles(),
      source: document.querySelector('.card__source')?.textContent ?? null,
    },
    null,
    1,
  )
})()
