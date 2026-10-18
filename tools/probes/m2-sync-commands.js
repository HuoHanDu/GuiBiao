// 开发期探针：M2′ 的 Rust 命令在真窗口里跑一遍。
// 注意：restore 会**物理替换**本地内容，所以这里只做"导出 → 原样写回"的幂等验证。
(async () => {
  const shell = await import('/src/shell/tauri.ts')

  const before = {
    schemaVersion: await shell.readAppSchemaVersion(),
    syncState: await shell.readSyncState(),
  }

  const exported = await shell.exportTables()
  const countsOf = (tables) =>
    Object.fromEntries(Object.entries(tables).map(([name, rows]) => [name, rows.length]))

  const countsBefore = countsOf(exported.tables)
  const taskTitlesBefore = (exported.tables.task ?? []).map((row) => row.title)

  // ① 幂等回写：把刚导出的内容原样写回去
  const restoreCounts = await shell.restoreTables(exported.tables)

  const reExported = await shell.exportTables()
  const countsAfter = countsOf(reExported.tables)
  const taskTitlesAfter = (reExported.tables.task ?? []).map((row) => row.title)

  // ② 顺手验一下"挡住不认识的表"（在任何写入之前就该失败）
  let guardError = null
  try {
    await shell.restoreTables({ sync_state: [{ id: 1 }] })
  } catch (error) {
    guardError = String(error)
  }

  // ③ 验一下脏标记：写一条待办再删掉（点完就清理，不留垃圾）
  const dirtyBefore = (await shell.readSyncState()).dirty
  const probeId = `task-probe-${Date.now()}`
  await shell.createTask({ id: probeId, title: '探针：验脏标记（马上删）', dueAtUs: null })
  const dirtyAfterWrite = (await shell.readSyncState()).dirty
  await shell.deleteTask(probeId)

  return JSON.stringify(
    {
      schemaVersion: before.schemaVersion,
      syncStateBefore: before.syncState,
      countsBefore,
      countsAfter,
      sameCounts: JSON.stringify(countsBefore) === JSON.stringify(countsAfter),
      sameTaskTitles: JSON.stringify(taskTitlesBefore) === JSON.stringify(taskTitlesAfter),
      taskTitleSample: taskTitlesAfter.slice(0, 3),
      restoreCounts,
      guardError: guardError === null ? null : guardError.slice(0, 80),
      dirtyBefore,
      dirtyAfterWrite,
      syncStateAfter: await shell.readSyncState(),
    },
    null,
    1,
  )
})()
