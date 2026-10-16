// 开发期探针：打开「＋ 新建」，报告目录里列了哪些类型。
(async () => {
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

  const buttons = Array.from(document.querySelectorAll('.app__action')).map((button) => ({
    text: button.textContent.trim(),
    disabled: button.disabled,
  }))

  document.querySelector('.app__action:nth-child(1)').click()
  await sleep(700)

  const chooser = document.querySelector('.chooser')
  const items = Array.from(chooser?.querySelectorAll('.chooser__item') ?? []).map((item) => ({
    name: item.querySelector('.chooser__name')?.textContent ?? '',
    disabled: item.disabled,
  }))

  return JSON.stringify({ toolbar: buttons, chooserOpen: chooser?.open ?? null, items })
})()
