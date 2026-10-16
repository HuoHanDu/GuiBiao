// 开发期探针：激活某张卡 → 打开编辑器 → 删除它。
// 用法（两步）：
//   node tools/cdp-eval.mjs "window.__gbDelete='progress-fde39aea'"
//   node tools/cdp-eval.mjs --file tools/probes/m1-delete-card.js
(async () => {
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
  const id = window.__gbDelete
  const api = window.__gbApi

  api.getPanel(id)?.api.setActive()
  await sleep(600)

  document.querySelector('.app__action:nth-child(2)').click() // ✎ 编辑这张卡
  await sleep(700)

  const editor = document.querySelector('.editor:not(.chooser)')
  const eyebrow = editor?.querySelector('.editor__eyebrow')?.textContent ?? null
  const deleteButton = Array.from(editor?.querySelectorAll('.editor__button') ?? []).find((button) =>
    button.textContent.includes('删除'),
  )
  deleteButton?.click()
  await sleep(900)

  return JSON.stringify({
    deleted: id,
    eyebrow,
    panelsAfter: api.panels.map((panel) => panel.id),
    dialogsLeft: document.querySelectorAll('dialog').length,
  })
})()
