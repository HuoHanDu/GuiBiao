// 开发期探针：走一遍 M3′ 的主链路 —— 一句话 → AI 出提案 → 变更卡片 diff（**不确认**）。
(async () => {
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
  const shell = await import('/src/shell/tauri.ts')
  const ai = await import('/src/data/ai.ts')

  // 凭据读得到吗（不打印密钥本身）
  const credentials = await shell.readAiCredentials()
  const credentialCheck = {
    baseURL: credentials.baseURL,
    model: credentials.model,
    apiKeyLength: String(credentials.apiKey ?? '').length,
  }

  const prompt = '给我加一张「这个月还剩几天」的指标卡，标签写「本月剩余」'
  const startedAt = Date.now()
  const proposal = await ai.askAiForDefinition(prompt)
  const elapsedMs = Date.now() - startedAt

  return JSON.stringify(
    {
      credentialCheck,
      elapsedMs,
      ok: proposal.ok,
      reason: proposal.ok ? null : proposal.reason,
      raw: proposal.ok ? null : String(proposal.raw).slice(0, 400),
      definition: proposal.ok
        ? {
            id: proposal.definition.id,
            type: proposal.definition.type,
            title: proposal.definition.title,
            props: proposal.definition.props,
            data: proposal.definition.data,
          }
        : null,
    },
    null,
    1,
  )
})()
