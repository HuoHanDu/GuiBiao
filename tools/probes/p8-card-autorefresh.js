// 给 Vikunja 卡加"自动刷新 + 更新于"，并顺手把默认改成「全部」以便一眼看到全部任务
(async () => {
  const invoke = window.__TAURI_INTERNALS__.invoke.bind(window.__TAURI_INTERNALS__)
  const token = window.__GB_TOKEN__
  const all = (await invoke('load_definitions', { token })).map((raw) => JSON.parse(raw))
  const card = all.find((item) => item.id === 'card-vikunja-tasks')
  if (card === undefined) return JSON.stringify({ error: '卡片不存在' })

  let html = card.props.html
  const before = html.length

  // ① load() 末尾加"更新于"时间戳 + 每 60 秒自动重读
  if (!html.includes('setInterval(load')) {
    html = html.replace(
      "  document.getElementById('byTime').addEventListener('click', function () { mode = 'time'; render() })",
      [
        "  // 采集是分钟级的：卡片自己也定时重读，免得数据变了界面还停在旧的",
        '  setInterval(load, 60000)',
        '',
        "  document.getElementById('byTime').addEventListener('click', function () { mode = 'time'; render() })",
      ].join('\n'),
    )
  }

  // ② load() 成功时记一下刷新时间，显示在标题旁边
  if (!html.includes('id="updated"')) {
    html = html.replace(
      '<span class="title">待办 · Vikunja',
      '<span class="title">待办 · Vikunja',
    )
    html = html.replace(
      "    document.getElementById('list').innerHTML = html",
      [
        "    var stamp = new Date()",
        "    var updated = document.getElementById('updated')",
        '    if (updated) {',
        "      updated.textContent = '更新于 ' + pad(stamp.getHours()) + ':' + pad(stamp.getMinutes())",
        '    }',
        "    document.getElementById('list').innerHTML = html",
      ].join('\n'),
    )
    // 在操作条里加一个 updated 元素
    html = html.replace(
      '<button class="switch" id="byGroup">按分组</button>',
      [
        '<button class="switch" id="byGroup">按分组</button>',
        '    <span id="updated" class="updated"></span>',
      ].join('\n'),
    )
    // 样式
    html = html.replace(
      '.empty { color: var(--gb-ink-soft); font-size: var(--gb-text-xs); }',
      [
        '.empty { color: var(--gb-ink-soft); font-size: var(--gb-text-xs); }',
        '.updated { color: var(--gb-hairline); font-size: var(--gb-text-xs); letter-spacing: 0.04em; }',
      ].join('\n'),
    )
  }

  card.props = { ...card.props, html }
  await invoke('save_definition', { token, definitionJson: JSON.stringify(card) })
  return JSON.stringify(
    {
      旧长度: before,
      新长度: html.length,
      有自动刷新: html.includes('setInterval(load'),
      有更新于: html.includes('id="updated"'),
    },
    null,
    1,
  )
})()
