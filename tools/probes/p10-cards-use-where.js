// 把两张卡改成用 where 按来源过滤（Q27 落地）
(async () => {
  const invoke = window.__TAURI_INTERNALS__.invoke.bind(window.__TAURI_INTERNALS__)
  const token = window.__GB_TOKEN__
  const all = (await invoke('load_definitions', { token })).map((raw) => JSON.parse(raw))
  const out = {}

  // ── opencode 额度卡：直接 where: { source: 'oc-usage' } ─────────────
  const quota = all.find((item) => item.id === 'card-opencode-usage')
  if (quota !== undefined) {
    let html = quota.props.html
    html = html.replace(
      /      \/\/ 采集器把整份 JSON 存成一行（source = oc-usage）；查询没有"按来源过滤"，\n      \/\/ 所以取最近 200 行再自己挑（行数很少，够用）。\n      var result = await gbQuery\(\{\n        table: 'collector_row',\n        columns: \['source', 'payload_json'\],\n        limit: 200\n      \}\)/,
      [
        '      // 按来源过滤（Q27 之后 gbQuery 支持 where），只取 oc-usage 这一行',
        '      var result = await gbQuery({',
        "        table: 'collector_row',",
        "        columns: ['source', 'payload_json'],",
        "        where: { source: SOURCE },",
        '        limit: 5',
        '      })',
      ].join('\n'),
    )
    // 循环里不再需要自己筛 source，但保留判断也无害；这里改成直接取第一行
    html = html.replace(
      /      var row = null\n      for \(var i = 0; i < result\.rows\.length; i\+\+\) \{\n        var item = result\.rows\[i\]\n        if \(item\.source !== SOURCE\) continue\n        try \{\n          var parsed = JSON\.parse\(item\.payload_json\)\n          if \(parsed && parsed\.usage\) \{ row = parsed; break \}\n        \} catch \(error\) \{ \/\* 坏行跳过 \*\/ \}\n      \}/,
      [
        '      var row = null',
        '      for (var i = 0; i < result.rows.length; i += 1) {',
        '        try {',
        '          var parsed = JSON.parse(result.rows[i].payload_json)',
        '          if (parsed && parsed.usage) { row = parsed; break }',
        '        } catch (error) { /* 坏行跳过 */ }',
        '      }',
      ].join('\n'),
    )
    quota.props = { ...quota.props, html }
    await invoke('save_definition', { token, definitionJson: JSON.stringify(quota) })
    out.opencode = { 用了where: html.includes('where: { source: SOURCE }') }
  }

  // ── Vikunja 卡：两个来源各查一次 ────────────────────────────────
  const vk = all.find((item) => item.id === 'card-vikunja-tasks')
  if (vk !== undefined) {
    let html = vk.props.html
    html = html.replace(
      /      var result = await gbQuery\(\{\n        table: 'collector_row',\n        columns: \['source', 'payload_json'\],\n        limit: 200, \/\/ 内核单次查询上限 200 行\n      \}\)/,
      [
        '      // 两个来源各查一次（where 按来源过滤，Q27）',
        '      var tasksResult = await gbQuery({',
        "        table: 'collector_row',",
        "        columns: ['source', 'payload_json'],",
        "        where: { source: 'vk-tasks' },",
        '        limit: 200,',
        '      })',
        '      var projectsResult = await gbQuery({',
        "        table: 'collector_row',",
        "        columns: ['source', 'payload_json'],",
        "        where: { source: 'vk-projects' },",
        '        limit: 50,',
        '      })',
        '      var result = { rows: tasksResult.rows.concat(projectsResult.rows) }',
      ].join('\n'),
    )
    vk.props = { ...vk.props, html }
    await invoke('save_definition', { token, definitionJson: JSON.stringify(vk) })
    out.vikunja = { 用了两次where: (html.match(/where: \{ source:/g) ?? []).length }
  }

  return JSON.stringify(out, null, 1)
})()
