// 整理 opencode 三个额度格子的标签与单位
(async () => {
  const invoke = window.__TAURI_INTERNALS__.invoke.bind(window.__TAURI_INTERNALS__)
  const token = window.__GB_TOKEN__
  const raw = await invoke('read_settings', { token })
  const items = JSON.parse(raw['statusbar.custom'] ?? '[]')

  const fix = {
    'oc-rolling': { label: '5 小时', suffix: '%', field: 'usage.rolling.percent' },
    'oc-weekly': { label: '本周', suffix: '%', field: 'usage.weekly.percent' },
    'oc-monthly': { label: '本月', suffix: '%', field: 'usage.monthly.percent' },
  }
  for (const item of items) {
    const patch = fix[item.id]
    if (patch !== undefined) Object.assign(item, patch)
  }
  await invoke('write_setting', { token, key: 'statusbar.custom', value: JSON.stringify(items) })
  return JSON.stringify({ 格子: items.map((item) => `${item.label}=${item.suffix ?? ''}`) })
})()
