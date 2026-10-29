// 配置 opencode Go 用量采集器：凭据 → 计划 → 立刻跑一次 → 验证
(async () => {
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
  const invoke = window.__TAURI_INTERNALS__.invoke.bind(window.__TAURI_INTERNALS__)
  const token = window.__GB_TOKEN__
  const out = {}

  // ⚠️ 不要把真实 key 写进仓库：这个探针只留占位符，
  // 实际配置请在应用里操作，或用一个环境变量/临时文件把 key 传进来。
  const KEY = '<在这里填 opencode API key，但不要提交>'

  // ① 凭据：只在内核里，卡片看不到
  await invoke('save_credential', {
    token,
    host: 'opencode.ai',
    headers: { authorization: 'Bearer ' + KEY },
  })
  out.凭据 = await invoke('list_credential_sites', { token })

  // ② 采集计划
  await invoke('save_collector', {
    token,
    plan: {
      id: 'opencode-go-usage',
      name: 'opencode Go 用量',
      url: 'https://opencode.ai/zen/go/v1/usage',
      allowHost: 'opencode.ai',
      source: 'oc-usage',
      intervalSeconds: 300,
      enabled: true,
      nextRunAtUs: 0,
    },
  })

  // ③ 立刻抓一次
  try {
    out.抓取写入行数 = await invoke('run_collector_now', { token, id: 'opencode-go-usage' })
  } catch (error) {
    out.抓取失败 = String(error)
  }

  // ④ 计划状态
  const plans = await invoke('list_collectors', { token })
  out.计划 = plans
    .filter((plan) => plan.source === 'oc-usage')
    .map((plan) => ({
      名称: plan.name,
      间隔秒: plan.intervalSeconds,
      状态: plan.lastStatus,
      行数: plan.lastRows,
      失败次数: plan.failCount,
    }))

  // ⑤ 看返回内容
  const samples = await invoke('collector_preview', { token, source: 'oc-usage' })
  out.样本数 = samples.length
  if (samples.length > 0) {
    const payload = JSON.parse(samples[0].payloadJson)
    out.用量 = payload.usage ?? payload
  }

  return JSON.stringify(out, null, 1)
})()
