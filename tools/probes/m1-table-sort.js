// 开发期探针：激活表格卡，连点表头 title，看排序怎么变（正序 → 倒序 → 取消）。
(async () => {
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
  const api = window.__gbApi
  const tablePanel = api.panels.map((panel) => panel.id).find((id) => id.startsWith('table-'))
  api.getPanel(tablePanel)?.api.setActive()
  await sleep(900)

  const snapshot = () => {
    const table = document.querySelector('.table')
    return {
      arrow: Array.from(document.querySelectorAll('.table__head'))
        .find((button) => button.textContent.trim().startsWith('title'))
        ?.textContent.trim(),
      titles: Array.from(table.querySelectorAll('tbody tr')).map(
        (row) => row.querySelectorAll('td')[1]?.textContent,
      ),
      source: document.querySelector('.card__source')?.textContent ?? null,
    }
  }

  const steps = [snapshot()]
  for (let index = 0; index < 3; index += 1) {
    const head = Array.from(document.querySelectorAll('.table__head')).find((button) =>
      button.textContent.trim().startsWith('title'),
    )
    head.click()
    await sleep(900)
    steps.push(snapshot())
  }

  return JSON.stringify({ tablePanel, steps }, null, 1)
})()
