// 开发期探针：在编辑器里改成一份**有效**的配置并保存，然后读回界面与库的痕迹。
(async () => {
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
  const setValue = (element, value) => {
    const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
    setter.call(element, value)
    element.dispatchEvent(new Event('input', { bubbles: true }))
  }

  setValue(document.querySelector('#editor-title'), '新年倒计时')
  setValue(document.querySelector('#editor-props-label'), '距离元旦')
  setValue(document.querySelector('#editor-source'), "days_between(now(), date('2027-01-01'))")
  await sleep(400)

  const dialog = document.querySelector('.editor')
  const readout = dialog.querySelector('.editor__readout').textContent
  const saveButton = Array.from(dialog.querySelectorAll('.editor__button')).find((button) =>
    button.textContent.includes('保存'),
  )
  const wasDisabled = saveButton.disabled
  saveButton.click()
  await sleep(700)

  return JSON.stringify({
    readoutBeforeSave: readout,
    saveWasDisabled: wasDisabled,
    dialogStillOpen: document.querySelector('.editor')?.open ?? false,
    tabs: Array.from(document.querySelectorAll('.dv-tab')).map((tab) => tab.textContent),
    card: document.querySelector('.metric')?.textContent ?? null,
  })
})()
