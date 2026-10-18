// 开发期探针：新建「按钮」→ 保存 → 点它 → 看它是不是真的触发了"加一条待办"的动作。
// 顺带报告「＋ 新建」里的完整类型清单（M1′ 收尾：8 个是否齐了）。
(async () => {
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

  // 1) 目录里有哪些类型
  const newButton = Array.from(document.querySelectorAll('.app__action')).find((button) =>
    button.textContent.includes('＋ 新建'),
  )
  newButton.click()
  await sleep(800)
  const chooser = document.querySelector('dialog.chooser')
  const catalog = Array.from(chooser.querySelectorAll('.chooser__item')).map((item) => ({
    name: item.querySelector('.chooser__name')?.textContent,
    disabled: item.disabled,
  }))
  const plannedSection = chooser.textContent.includes('还没做')

  // 2) 选「按钮」
  const item = Array.from(chooser.querySelectorAll('.chooser__item')).find(
    (button) => button.querySelector('.chooser__name')?.textContent === '按钮',
  )
  if (!item) return JSON.stringify({ catalog, plannedSection, error: '目录里没有「按钮」' })
  item.click()
  await sleep(1000)

  const editor = document.querySelector('dialog.editor:not(.chooser)')
  const editorInfo = {
    eyebrow: editor?.querySelector('.editor__eyebrow')?.textContent ?? null,
    fields: Array.from(editor?.querySelectorAll('.editor__input') ?? []).map((input) => ({
      id: input.id,
      value: input.value,
    })),
  }
  Array.from(editor.querySelectorAll('.editor__button'))
    .find((button) => button.textContent.includes('保存'))
    .click()
  await sleep(1500)

  // 3) 点新按钮卡上的按钮
  const actionButton = document.querySelector('.card__action')
  const before = {
    label: actionButton?.textContent ?? null,
    note: actionButton?.closest('.card')?.querySelector('.card__source')?.textContent ?? null,
  }
  actionButton?.click()
  await sleep(900)

  const dialogAfterClick = Array.from(document.querySelectorAll('dialog')).map((dialog) => ({
    label: dialog.getAttribute('aria-label'),
    open: dialog.open,
  }))

  // 关掉弹出的录入框，别留垃圾
  const composer = Array.from(document.querySelectorAll('dialog')).find(
    (dialog) => dialog.getAttribute('aria-label') === '加一条待办',
  )
  if (composer?.open) {
    Array.from(composer.querySelectorAll('.editor__button'))
      .find((button) => button.textContent.includes('取消'))
      ?.click()
    await sleep(600)
  }

  return JSON.stringify({ catalog, plannedSection, editorInfo, before, dialogAfterClick }, null, 1)
})()
