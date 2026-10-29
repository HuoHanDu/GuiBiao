// 把三个额度窗口做成状态栏格子（用"取字段"读 oc-usage 的 payload）
(async () => {
  const invoke = window.__TAURI_INTERNALS__.invoke.bind(window.__TAURI_INTERNALS__)
  const token = window.__GB_TOKEN__
  const raw = await invoke('read_settings', { token })
  const items = JSON.parse(raw['statusbar.custom'] ?? '[]')

  const wanted = [
    { id: 'oc-rolling', label: '5h%', field: 'usage.rolling.percent' },
    { id: 'oc-weekly', label: '周%', field: 'usage.weekly.percent' },
    { id: 'oc-monthly', label: '月%', field: 'usage.monthly.percent' },
  ]
  for (const item of wanted) {
    if (items.some((existing) => existing.id === item.id)) continue
    items.push({ ...item, kind: 'collector', source: 'oc-usage' })
  }
  await invoke('write_setting', { token, key: 'statusbar.custom', value: JSON.stringify(items) })
  return JSON.stringify({ 现在的自定义格子: items.map((item) => `${item.label}${item.field ? '←' + item.field : ''}`) }, null, 1)
})()
