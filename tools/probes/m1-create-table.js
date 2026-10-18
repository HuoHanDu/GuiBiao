// 开发期探针：新建「表格」→ 报告列与首行 → 连点表头 title，看排序怎么变（正序/倒序/取消）。
(async () => {
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
  const readTable = () => {
    const table = document.querySelector('.table')
    if (!table) return null
    return {
      headers: Array.from(table.querySelectorAll('th')).map((th) => th.textContent.trim()),
      rows: Array.from(table.querySelectorAll('tbody tr')).map((tr) =>
        Array.from(tr.querySelectorAll('td')).map((td) => td.textContent),
      ),
      source: document.querySelector('.card__source')?.textContent ?? null,
    }
  }
  const clickHeader = async (name) => {
    const head = Array.from(document.querySelectorAll('.table__head')).find((button) =>
      button.textContent.trim().startsWith(name),
    )
    if (!head) return `找不到表头 ${name}`
    head.click()
    await sleep(900)
    return null
  }

  // 1) 新建表格
  document.querySelector('.app__action:nth-child(1)').click()
  await sleep(700)
  const item = Array.from(document.querySelectorAll('.chooser__item')).find(
    (button) => button.querySelector('.chooser__name')?.textContent === '表格',
  )
  if (!item) return JSON.stringify({ error: '新建目录里没有「表格」' })
  item.click()
  await sleep(900)

  const editor = document.querySelector('.editor:not(.chooser)')
  const eyebrow = editor?.querySelector('.editor__eyebrow')?.textContent ?? null
  Array.from(editor.querySelectorAll('.editor__button'))
    .find((button) => button.textContent.includes('保存'))
    .click()
  await sleep(1400)

  const initial = readTable()

  // 2) 点表头 title 三次：正序 → 倒序 → 取消
  const steps = []
  for (let index = 0; index < 3; index += 1) {
    const problem = await clickHeader('title')
    const state = readTable()
    steps.push({
      problem,
      arrow: Array.from(document.querySelectorAll('.table__head'))
        .find((button) => button.textContent.trim().startsWith('title'))
        ?.textContent.trim(),
      firstTitles: state?.rows.map((row) => row[1]).slice(0, 3) ?? null,
      source: state?.source ?? null,
    })
  }

  return JSON.stringify({ eyebrow, initial, steps }, null, 1)
})()
