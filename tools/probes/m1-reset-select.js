// 开发期探针：把某张卡编辑器的某个下拉改掉并保存，返回保存后的列表行。
// 用法（两步）：
//   node tools/cdp-eval.mjs "window.__gbEdit={panel:'list-x',select:{'#editor-filter':'open'}}"
//   node tools/cdp-eval.mjs --file tools/probes/m1-reset-select.js
//
// 注意：按钮**按文字找**，不要用 nth-child —— 工具栏加过按钮，位置会变（踩过一次）。
(async () => {
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
  const job = window.__gbEdit
  const api = window.__gbApi

  const editButton = Array.from(document.querySelectorAll('.app__action')).find((button) =>
    button.textContent.includes('编辑这张卡'),
  )
  if (!editButton) return JSON.stringify({ error: '找不到「编辑这张卡」按钮' })

  api.getPanel(job.panel)?.api.setActive()
  await sleep(600)
  editButton.click()
  await sleep(900)

  const editor = document.querySelector('dialog.editor:not(.chooser)')
  if (!editor) return JSON.stringify({ error: '编辑器没打开', ariaLabels: Array.from(document.querySelectorAll('dialog')).map((d) => d.getAttribute('aria-label')) })

  for (const [selector, value] of Object.entries(job.select ?? {})) {
    const element = editor.querySelector(selector)
    if (!element) continue
    const setter = Object.getOwnPropertyDescriptor(window.HTMLSelectElement.prototype, 'value').set
    setter.call(element, value)
    element.dispatchEvent(new Event('change', { bubbles: true }))
  }
  await sleep(500)

  const readout = editor.querySelector('.editor__readout')?.textContent ?? null
  Array.from(editor.querySelectorAll('.editor__button'))
    .find((button) => button.textContent.includes('保存'))
    .click()
  await sleep(1300)

  return JSON.stringify({
    readoutBeforeSave: readout,
    rows: Array.from(document.querySelectorAll('.list__row')).map((row) => ({
      title: row.querySelector('.list__title')?.textContent ?? '',
      meta: row.querySelector('.list__meta')?.textContent ?? '',
      done: row.querySelector('.list__title')?.hasAttribute('data-done') ?? false,
      checked: row.querySelector('.list__check')?.checked ?? null,
    })),
    lines: Array.from(document.querySelectorAll('.list__row')).length,
    source: document.querySelector('.card__source')?.textContent ?? null,
  })
})()
