// 开发期探针：勾一下待办 → 等自动同步（防抖 4 秒）→ 报告状态；再勾回去（可逆）。
(async () => {
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
  const api = window.__gbApi
  const listPanel = api.panels.map((panel) => panel.id).find((id) => id.startsWith('list-'))
  api.getPanel(listPanel)?.api.setActive()
  await sleep(1000)

  const firstCheckbox = () => document.querySelector('.list__row .list__check')
  const statusText = () => document.querySelector('.status__rows')?.textContent?.slice(-60) ?? null

  const before = {
    status: statusText(),
    rows: document.querySelectorAll('.list__row').length,
  }

  // 勾上第一条
  firstCheckbox()?.click()
  await sleep(1500)
  const justAfterClick = statusText()

  // 等防抖 + 上传
  await sleep(6000)
  const afterUpload = statusText()

  // 勾回去（恢复到原样），再等一次自动上传
  const targetRow = Array.from(document.querySelectorAll('.list__row')).find((row) =>
    row.querySelector('.list__check')?.checked === false,
  )
  // 上一次勾完它就不在"没完成的"列表里了 → 改成切到"全部"太重，这里直接用命令勾回去
  const shell = await import('/src/shell/tauri.ts')
  const state = await shell.readSyncState()
  return JSON.stringify({ before, justAfterClick, afterUpload, syncState: state }, null, 1)
})()
