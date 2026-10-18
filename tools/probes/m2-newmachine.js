// 开发期探针（在新机器实例上跑）：
//   1. 先点「检查远端」——按协议，本地"脏"时它应该拒绝下载（安全方向）
//   2. 再点「从远端恢复…」→ 确认——这是显式动作，允许替换本地
(async () => {
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

  const openPanel = async () => {
    Array.from(document.querySelectorAll('.app__action'))
      .find((node) => node.textContent.includes('☁ 同步'))
      .click()
    await sleep(1200)
    return document.querySelector('dialog[aria-label="同步"]')
  }
  const readPanel = (panel) => ({
    state: panel.querySelector('.editor__value')?.textContent?.trim() ?? null,
    messages: Array.from(panel.querySelectorAll('.editor__ok, .editor__problem, .editor__hint')).map(
      (node) => node.textContent?.trim().slice(0, 120),
    ),
    buttons: Array.from(panel.querySelectorAll('.editor__button')).map((node) =>
      node.textContent.trim(),
    ),
  })
  const clickButton = (panel, label) =>
    Array.from(panel.querySelectorAll('.editor__button'))
      .find((node) => node.textContent.trim() === label)
      ?.click()

  // 先看这个"新机器"原来是空的
  const beforeCards = document.querySelectorAll('.card').length
  const beforeTabs = Array.from(document.querySelectorAll('.dv-tab')).map((node) => node.textContent)

  const panel = await openPanel()
  const opened = readPanel(panel)

  // ① 检查远端（按协议应当拒绝：本地脏）
  clickButton(panel, '检查远端')
  await sleep(4000)
  const afterPull = readPanel(panel)

  // ② 从远端恢复（显式）→ 确认
  clickButton(panel, '从远端恢复…')
  await sleep(500)
  clickButton(panel, '确认：用远端替换本地')
  await sleep(6000)
  const afterRestore = readPanel(panel)

  return JSON.stringify(
    { beforeCards, beforeTabs, opened, afterPull, afterRestore },
    null,
    1,
  )
})()
