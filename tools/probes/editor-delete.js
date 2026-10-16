// 开发期探针：加一张卡 → 打开编辑器 → 删掉它，看格子、定义、库三处是否一致。
(async () => {
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
  const api = window.__gbApi

  // 1) 用工具栏加一张倒计时卡（它是新加的，dokview 会把它设为当前面板）
  document.querySelector('.app__action:nth-child(1)').click()
  await sleep(800)
  const activeId = api.activePanel?.id ?? null

  // 2) 打开编辑器，确认对准的就是这张新卡
  document.querySelector('.app__action:nth-child(4)').click()
  await sleep(700)
  const dialogOpen = document.querySelector('.editor')?.open ?? false
  const eyebrow = document.querySelector('.editor__eyebrow')?.textContent ?? null

  // 3) 删掉它
  const deleteButton = Array.from(document.querySelectorAll('.editor__button')).find((button) =>
    button.textContent.includes('删除'),
  )
  deleteButton.click()
  await sleep(900)

  return JSON.stringify({
    deletedId: activeId,
    dialogWasOpen: dialogOpen,
    eyebrow,
    panelsAfterDelete: api.panels.map((panel) => panel.id),
    dialogStillInDom: document.querySelectorAll('.editor').length,
  })
})()
