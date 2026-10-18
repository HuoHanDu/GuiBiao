// 开发期探针：点「☁ 同步」→ 读本机进度 → 点「上传」→ 读结果。
(async () => {
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
  const buttonText = () =>
    Array.from(document.querySelectorAll('.app__action')).map((node) => node.textContent.trim())

  Array.from(document.querySelectorAll('.app__action'))
    .find((node) => node.textContent.includes('☁ 同步'))
    .click()
  await sleep(900)

  const panel = document.querySelector('dialog[aria-label="同步"]')
  if (!panel) return JSON.stringify({ error: '同步面板没打开', buttons: buttonText() })

  const readPanel = () => ({
    state: panel.querySelector('.editor__value')?.textContent?.trim() ?? null,
    message: Array.from(panel.querySelectorAll('.editor__ok, .editor__problem')).map((node) =>
      node.textContent?.trim(),
    ),
    buttons: Array.from(panel.querySelectorAll('.editor__button')).map((node) =>
      node.textContent.trim(),
    ),
  })

  const before = readPanel()

  // 点「上传」
  const upload = Array.from(panel.querySelectorAll('.editor__button')).find((node) =>
    node.textContent.trim() === '上传',
  )
  upload.click()
  await sleep(4000)

  const afterUpload = readPanel()

  return JSON.stringify({ before, afterUpload }, null, 1)
})()
