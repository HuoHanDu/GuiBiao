// 开发期探针：把某张卡编辑器的某个下拉改掉并保存，返回保存后的第一张卡片文字。
// 用法（两步）：
//   node tools/cdp-eval.mjs "window.__gbEdit={panel:'list-x',select:{'#editor-filter':'open'}}"
//   node tools/cdp-eval.mjs --file tools/probes/m1-reset-select.js
(async () => {
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
  const job = window.__gbEdit
  const api = window.__gbApi

  api.getPanel(job.panel)?.api.setActive()
  await sleep(500)
  document.querySelector('.app__action:nth-child(2)').click() // ✎ 编辑这张卡
  await sleep(800)

  const editor = document.querySelector('.editor:not(.chooser)')
  for (const [selector, value] of Object.entries(job.select ?? {})) {
    const element = editor.querySelector(selector)
    if (!element) continue
    const setter = Object.getOwnPropertyDescriptor(window.HTMLSelectElement.prototype, 'value').set
    setter.call(element, value)
    element.dispatchEvent(new Event('change', { bubbles: true }))
  }
  await sleep(400)

  const readout = editor.querySelector('.editor__readout')?.textContent ?? null
  Array.from(editor.querySelectorAll('.editor__button'))
    .find((button) => button.textContent.includes('保存'))
    .click()
  await sleep(1200)

  return JSON.stringify({
    readoutBeforeSave: readout,
    rows: Array.from(document.querySelectorAll('.list__row')).map((row) => row.textContent),
    card: document.querySelector('.card')?.textContent ?? null,
  })
})()
