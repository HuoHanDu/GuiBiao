// 把 Vikunja 两条采集计划的间隔改成 60 秒（更及时）
(async () => {
  const invoke = window.__TAURI_INTERNALS__.invoke.bind(window.__TAURI_INTERNALS__)
  const token = window.__GB_TOKEN__
  const plans = await invoke('list_collectors', { token })
  const out = { 改前: plans.map((plan) => `${plan.name}=${plan.intervalSeconds}s`) }
  for (const plan of plans) {
    if (plan.source !== 'vk-tasks' && plan.source !== 'vk-projects') continue
    await invoke('save_collector', { token, plan: { ...plan, intervalSeconds: 60 } })
  }
  const after = await invoke('list_collectors', { token })
  out.改后 = after.map((plan) => `${plan.name}=${plan.intervalSeconds}s (${plan.lastStatus ?? '未跑'})`)
  return JSON.stringify(out, null, 1)
})()
