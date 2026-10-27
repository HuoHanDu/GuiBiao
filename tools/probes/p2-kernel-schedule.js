// 验收：内核定时采集（不靠任何卡片驱动）
(async () => {
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
  const shell = await import('/src/shell/tauri.ts')
  const api = window.__gbApi

  // 先把工作台上的卡片全关掉：证明数据增长不是卡片驱动的
  for (const panel of api.panels) {
    if (panel.id !== 'today' && panel.id !== 'board' && panel.id !== 'agenda' && panel.id !== 'assistant') {
      try {
        panel.api.close()
      } catch {
        // 忽略
      }
    }
  }
  await sleep(800)

  const before = (await shell.queryRows({ table: 'collector_row', limit: 500 })).rows.length

  // 建一条 10 秒一次的采集计划（本地示例站）
  const plan = {
    id: 'plan-demo-feed',
    name: '本地示例站',
    url: 'http://127.0.0.1:8123/feed',
    allowHost: '127.0.0.1',
    source: 'plan-feed',
    intervalSeconds: 10,
    enabled: true,
    nextRunAtUs: 0,
  }
  await shell.saveCollector(plan)

  // 等两轮（10 秒一次，调度器每 5 秒扫一次）
  await sleep(26000)

  const afterRows = (await shell.queryRows({ table: 'collector_row', limit: 500 })).rows
  const mine = afterRows.filter((row) => row.source === 'plan-feed')
  const plans = await shell.listCollectors()
  const runs = await shell.recentCollectorRuns(5)

  return JSON.stringify(
    {
      卡片是否全关: api.panels.map((panel) => panel.id),
      采集前行数: before,
      采集后行数: afterRows.length,
      这条计划写入行数: mine.length,
      计划状态: plans.find((item) => item.id === 'plan-demo-feed') ?? null,
      最近运行: runs.slice(0, 3),
      抓到的内容: mine.slice(0, 3).map((row) => row.payload_json),
    },
    null,
    1,
  )
})()
