// 开发期探针：用「＋ 待办」造一条带日期的待办（给截图和后续操作准备素材）。
(async () => {
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
  const setValue = (element, value) => {
    const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
    setter.call(element, value)
    element.dispatchEvent(new Event('input', { bubbles: true }))
  }

  const composerButton = Array.from(document.querySelectorAll('.app__action')).find((button) =>
    button.textContent.includes('＋ 待办'),
  )
  composerButton.click()
  await sleep(900)

  const dialog = Array.from(document.querySelectorAll('dialog')).find(
    (item) => item.getAttribute('aria-label') === '加一条待办',
  )
  setValue(dialog.querySelector('#task-title'), '截图用的这条（待删）')
  setValue(dialog.querySelector('#task-due'), '2026-11-15')
  await sleep(300)
  Array.from(dialog.querySelectorAll('.editor__button'))
    .find((button) => button.textContent.includes('加进去'))
    .click()
  await sleep(1500)

  return JSON.stringify({
    rows: Array.from(document.querySelectorAll('.list__title')).map((node) => node.textContent),
    actionsPerRow: Array.from(document.querySelectorAll('.list__row')).map(
      (row) => row.querySelectorAll('.list__action').length,
    ),
  })
})()
