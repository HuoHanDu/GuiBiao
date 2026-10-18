// 开发期探针：走一遍写入闭环 —— 加一条待办 → 列表里出现 → 勾完成 → 从"没完成的"列表里消失。
(async () => {
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
  const api = window.__gbApi
  const listPanel = api.panels.map((panel) => panel.id).find((id) => id.startsWith('list-'))
  api.getPanel(listPanel)?.api.setActive()
  await sleep(900)

  const readRows = () =>
    Array.from(document.querySelectorAll('.list__row')).map((row) => ({
      title: row.querySelector('.list__title')?.textContent ?? '',
      meta: row.querySelector('.list__meta')?.textContent ?? '',
      hasCheck: row.querySelector('.list__check') !== null,
    }))

  const before = readRows()

  // 1) 点「＋ 待办」
  document.querySelector('.app__action:nth-child(1)').click()
  await sleep(800)
  const composer = Array.from(document.querySelectorAll('dialog')).find((d) =>
    d.getAttribute('aria-label') === '加一条待办',
  )
  const composerOpen = composer?.open ?? null

  // 2) 填标题与截止日（受控输入要用原生 setter 才能让 React 收到）
  const setValue = (element, value) => {
    const proto = element.tagName === 'TEXTAREA' ? window.HTMLTextAreaElement : window.HTMLInputElement
    const setter = Object.getOwnPropertyDescriptor(proto.prototype, 'value').set
    setter.call(element, value)
    element.dispatchEvent(new Event('input', { bubbles: true }))
  }
  setValue(composer.querySelector('#task-title'), '探针加的这条（写入闭环）')
  setValue(composer.querySelector('#task-due'), '2026-10-25')
  await sleep(300)

  const addButton = Array.from(composer.querySelectorAll('.editor__button')).find((button) =>
    button.textContent.includes('加进去'),
  )
  addButton.click()
  await sleep(1500)

  const afterAdd = readRows()
  const composerClosed = !document.querySelector('dialog[aria-label="加一条待办"]')?.open

  // 3) 勾掉刚加的那条
  const target = Array.from(document.querySelectorAll('.list__row')).find((row) =>
    row.querySelector('.list__title')?.textContent?.includes('探针加的这条'),
  )
  const checkbox = target?.querySelector('.list__check')
  const hadCheckbox = checkbox !== null && checkbox !== undefined
  checkbox?.click()
  await sleep(1500)

  return JSON.stringify(
    {
      listPanel,
      before,
      composerOpen,
      composerClosed,
      afterAdd,
      hadCheckbox,
      afterToggle: readRows(),
      sourceLines: Array.from(document.querySelectorAll('.card__source')).map((s) => s.textContent),
    },
    null,
    1,
  )
})()
