// 开发期探针：在编辑器的表达式框里写一个**错的**表达式，读回实时反馈。
// （用 `node tools/cdp-eval.mjs --file tools/probes/editor-bad-expr.js` 跑）
(async () => {
  const setValue = (element, value) => {
    const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
    setter.call(element, value)
    element.dispatchEvent(new Event('input', { bubbles: true }))
  }

  setValue(document.querySelector('#editor-source'), "days_between(now(), date('2026-12-26')")
  await new Promise((resolve) => setTimeout(resolve, 400))

  const dialog = document.querySelector('.editor')
  const saveButton = Array.from(dialog.querySelectorAll('.editor__button')).find((button) =>
    button.textContent.includes('保存'),
  )

  return JSON.stringify({
    readout: dialog.querySelector('.editor__readout').textContent,
    saveDisabled: saveButton.disabled,
  })
})()
