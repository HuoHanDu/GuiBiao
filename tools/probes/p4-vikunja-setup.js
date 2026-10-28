// 装配：凭据 → 两条采集计划（tasks/projects）→ 跑一次 → 保存卡片定义
(async () => {
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
  const invoke = window.__TAURI_INTERNALS__.invoke.bind(window.__TAURI_INTERNALS__)
  const token = window.__GB_TOKEN__
  const out = {}

  // ① 凭据：内核抓取时注入；卡片永远看不到
  await invoke('save_credential', {
    token,
    host: 'task.huohandu.cn',
    headers: { authorization: 'Bearer tk_2e478638377e2e9bb76a7e16275e79be3c9332d3' },
  })
  out.凭据 = await invoke('list_credential_sites', { token })

  // ② 两条采集计划：任务 + 分组（Vikunja 的"分组"就是 project）
  const plan = (id, name, path, source, interval) => ({
    id,
    name,
    url: `https://task.huohandu.cn/api/v1/${path}`,
    allowHost: 'task.huohandu.cn',
    source,
    intervalSeconds: interval,
    enabled: true,
    nextRunAtUs: 0,
  })
  await invoke('save_collector', { token, plan: plan('vikunja-tasks', 'Vikunja 任务', 'tasks', 'vk-tasks', 300) })
  await invoke('save_collector', { token, plan: plan('vikunja-projects', 'Vikunja 分组', 'projects', 'vk-projects', 300) })

  // ③ 立刻跑一次，让卡片马上有数据
  out.任务抓取 = await invoke('run_collector_now', { token, id: 'vikunja-tasks' })
  out.分组抓取 = await invoke('run_collector_now', { token, id: 'vikunja-projects' })
  out.计划 = (await invoke('list_collectors', { token })).map((item) => ({
    name: item.name,
    source: item.source,
    status: item.lastStatus,
    rows: item.lastRows,
  }))

  return JSON.stringify(out, null, 1)
})()
