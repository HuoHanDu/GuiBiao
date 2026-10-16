// 开发期探针：按类型名新建一张卡（可选立刻保存），一次调用到底。
// 用法（两步）：
//   node tools/cdp-eval.mjs "window.__gbCreate={type:'进度',save:true}"
//   node tools/cdp-eval.mjs --file tools/probes/m1-create-type.js
(async () => {
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
  const wanted = window.__gbCreate ?? { type: '进度', save: true }
  const trace = []

  document.querySelector('.app__action:nth-child(1)').click() // ＋ 新建
  await sleep(700)

  const item = Array.from(document.querySelectorAll('.chooser__item')).find(
    (button) => button.querySelector('.chooser__name')?.textContent === wanted.type,
  )
  if (!item) return JSON.stringify({ error: `找不到类型 ${wanted.type}` })
  item.click()
  await sleep(800)

  const editor = document.querySelector('.editor:not(.chooser)')
  trace.push({
    step: 'editor',
    eyebrow: editor?.querySelector('.editor__eyebrow')?.textContent ?? null,
    readout: editor?.querySelector('.editor__readout')?.textContent ?? null,
  })

  if (wanted.save) {
    const saveButton = Array.from(editor.querySelectorAll('.editor__button')).find((button) =>
      button.textContent.includes('保存'),
    )
    saveButton.click()
    await sleep(800)
  }

  return JSON.stringify({
    trace,
    saved: wanted.save ?? false,
    tabs: Array.from(document.querySelectorAll('.dv-tab')).map((tab) => tab.textContent),
    cards: Array.from(document.querySelectorAll('.card')).map((card) => card.textContent),
  })
})()
