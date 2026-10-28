// 诊断（简化版）：点「刷新」前后，同步状态有没有变脏
(async () => {
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
  const invoke = window.__TAURI_INTERNALS__.invoke.bind(window.__TAURI_INTERNALS__)
  const token = window.__GB_TOKEN__

  const read = async () => {
    const state = await invoke('read_sync_state', { token })
    return { dirty: state.dirty, localVersion: state.localVersion, lastSynced: state.lastSyncedAtUs }
  }

  const before = await read()
  const button = Array.from(document.querySelectorAll('.status__reload')).find(
    (node) => (node.textContent ?? '').trim() === '刷新',
  )
  button?.dispatchEvent(new MouseEvent('click', { bubbles: true }))
  await sleep(6000)
  const after = await read()

  return JSON.stringify(
    { 按钮找到: button !== undefined, 之前: before, 之后: after, dirty变了: before.dirty !== after.dirty },
    null,
    1,
  )
})()
