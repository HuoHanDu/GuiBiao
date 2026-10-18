// 开发期探针：拿伪造的列名 / 表名 / 注入串去打 query_rows，验证 Rust 侧白名单真的挡住了。
(async () => {
  const mod = await import('/src/shell/tauri.ts')
  const attempts = [
    { label: '伪造列名', query: { table: 'task', columns: ['title', 'password'] } },
    { label: '伪造表名（注入）', query: { table: 'user; DROP TABLE task' } },
    { label: '排序列里塞注入串', query: { table: 'task', orderBy: 'title" OR 1=1 --' } },
    { label: '不存在的过滤名', query: { table: 'task', filter: 'whatever' } },
    { label: '正常查询（对照）', query: { table: 'task', columns: ['title'], limit: 2 } },
  ]

  const results = []
  for (const attempt of attempts) {
    try {
      const result = await mod.queryRows(attempt.query)
      results.push({ label: attempt.label, ok: true, columns: result.columns, rows: result.rows })
    } catch (error) {
      results.push({ label: attempt.label, ok: false, error: String(error).slice(0, 160) })
    }
  }
  return JSON.stringify(results, null, 1)
})()
