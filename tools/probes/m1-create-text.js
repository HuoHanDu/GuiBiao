// 开发期探针：一次调用里完成「打开新建 → 选文本 → 填内容 → 保存」，并报告每一步。
// 一次调用到底，避免两次 CDP 之间页面状态被别的东西改动。
(async () => {
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
  const trace = []

  const setValue = (element, value) => {
    const prototype = element.tagName === 'TEXTAREA' ? window.HTMLTextAreaElement : window.HTMLInputElement
    const setter = Object.getOwnPropertyDescriptor(prototype.prototype, 'value').set
    setter.call(element, value)
    element.dispatchEvent(new Event('input', { bubbles: true }))
  }

  // 1) 打开「＋ 新建」
  document.querySelector('.app__action:nth-child(1)').click()
  await sleep(700)
  const names = Array.from(document.querySelectorAll('.chooser__name')).map((node) => node.textContent)
  trace.push({ step: 'chooser', items: names })

  // 2) 选「文本」（按名字精确匹配）
  const item = Array.from(document.querySelectorAll('.chooser__item')).find(
    (button) => button.querySelector('.chooser__name')?.textContent === '文本',
  )
  if (!item) return JSON.stringify({ trace, error: '找不到「文本」这一项' })
  item.click()
  await sleep(800)

  const editor = document.querySelector('.editor:not(.chooser)')
  trace.push({
    step: 'editor',
    open: editor?.open ?? null,
    eyebrow: editor?.querySelector('.editor__eyebrow')?.textContent ?? null,
    fields: Array.from(editor?.querySelectorAll('.editor__input') ?? []).map((input) => ({
      id: input.id,
      tag: input.tagName,
      value: input.value,
    })),
    readout: editor?.querySelector('.editor__readout')?.textContent ?? null,
  })

  // 3) 改标题与内容，保存
  setValue(editor.querySelector('#editor-title'), '随手记')
  setValue(editor.querySelector('#editor-text'), '第一行：文本组件不取数。\n第二行：换行要留住。')
  await sleep(400)
  const saveButton = Array.from(editor.querySelectorAll('.editor__button')).find((button) =>
    button.textContent.includes('保存'),
  )
  saveButton.click()
  await sleep(800)

  return JSON.stringify({
    trace,
    editorStillOpen: document.querySelector('.editor:not(.chooser)')?.open ?? false,
    tabs: Array.from(document.querySelectorAll('.dv-tab')).map((tab) => tab.textContent),
    cards: Array.from(document.querySelectorAll('.card')).map((card) => card.textContent),
  })
})()
