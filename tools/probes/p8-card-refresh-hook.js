// 让 Vikunja 卡响应"外壳刷新"：注册 gbOnRefresh(load)
(async () => {
  const invoke = window.__TAURI_INTERNALS__.invoke.bind(window.__TAURI_INTERNALS__)
  const token = window.__GB_TOKEN__
  const all = (await invoke('load_definitions', { token })).map((raw) => JSON.parse(raw))
  const card = all.find((item) => item.id === 'card-vikunja-tasks')
  if (card === undefined) return JSON.stringify({ error: '卡片不存在' })

  let html = card.props.html
  if (!html.includes('gbOnRefresh')) {
    html = html.replace(
      '  load()',
      [
        '  // 外壳点「刷新」时重新读一次（这张卡自己 gbQuery 取数，不靠 payload）',
        "  if (typeof gbOnRefresh === 'function') gbOnRefresh(load)",
        '',
        '  load()',
      ].join('\n'),
    )
  }
  card.props = { ...card.props, html }
  await invoke('save_definition', { token, definitionJson: JSON.stringify(card) })
  return JSON.stringify({ 有刷新响应: html.includes('gbOnRefresh(load)') })
})()
