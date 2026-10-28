// 诊断：点一次「刷新」到底写了什么（为什么同步会显示"有变动要上传"）
(async () => {
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
  const invoke = window.__TAURI_INTERNALS__.invoke.bind(window.__TAURI_INTERNALS__)
  const token = window.__GB_TOKEN__

  const snapshot = async () => {
    const state = await invoke('read_sync_state', { token })
    // 直接查 workspace 的 updated_at（布局最近一次写库的时间）
    const rows = await invoke('query_rows', {
      token,
      spec: { table: 'workspace', columns: ['id', 'updated_at_us'], limit: 5 },
    })
    return { dirty: state.dirty, localVersion: state.localVersion, workspaceUpdatedAt: rows.rows.map((row) => row.updated_at_us) }
  }

  const before = await snapshot()
  // 点「刷新」（就是状态条上那个按钮）
  const button = Array.from(document.querySelectorAll('.status__reload')).find(
    (node) => (node.textContent ?? '').trim() === '刷新',
  )
  button?.dispatchEvent(new MouseEvent('click', { bubbles: true }))
  await sleep(6000) // 等自动同步的 4 秒防抖 + 一次上传
  const after = await snapshot()

  return JSON.stringify(
    {
      按钮找到: button !== undefined,
      之前: before,
      之后: after,
      dirty变了: before.dirty !== after.dirty,
      布局写库了: JSON.stringify(before.workspaceUpdatedAt) !== JSON.stringify(after.workspaceUpdatedAt),
    },
    null,
    1,
  )
})()
