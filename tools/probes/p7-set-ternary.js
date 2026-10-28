// 给 CPU 格子加一个三元表达式，验证状态条能显示分支结果
(async () => {
  const invoke = window.__TAURI_INTERNALS__.invoke.bind(window.__TAURI_INTERNALS__)
  const token = window.__GB_TOKEN__
  const raw = await invoke('read_settings', { token })
  const items = JSON.parse(raw['statusbar.custom'] ?? '[]')
  const cpu = items.find((item) => item.metric === 'cpu')
  if (cpu === undefined) return JSON.stringify({ error: '没有 CPU 格子' })
  cpu.expr = "cpu > 10 ? '偏高 ' + round(cpu) : round(cpu) + '%'"
  await invoke('write_setting', { token, key: 'statusbar.custom', value: JSON.stringify(items) })
  return JSON.stringify({ 表达式: cpu.expr })
})()
