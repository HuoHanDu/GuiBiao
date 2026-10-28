// 诊断：启动后（用户什么都没做）同步是否已经"有改动"
(async () => {
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
  const invoke = window.__TAURI_INTERNALS__.invoke.bind(window.__TAURI_INTERNALS__)
  const token = window.__GB_TOKEN__
  await sleep(3000) // 给启动时的布局恢复 + 防抖保存留时间
  const state = await invoke('read_sync_state', { token })
  return JSON.stringify({ dirty: state.dirty, localVersion: state.localVersion, lastSyncedAtUs: state.lastSyncedAtUs })
})()
