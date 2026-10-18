// 开发期探针：新建「日历」→ 报告网格与排布 → 翻到上个月 / 下个月，看窗口是否真的换了。
(async () => {
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

  const snapshot = () => {
    const grid = Array.from(document.querySelectorAll('.calendar__cell'))
    const withItems = grid
      .map((cell, index) => ({
        index,
        day: cell.querySelector('.calendar__day')?.textContent,
        items: Array.from(cell.querySelectorAll('.calendar__item')).map((item) => item.textContent),
        outside: cell.hasAttribute('data-outside'),
        today: cell.hasAttribute('data-today'),
      }))
      .filter((cell) => cell.items.length > 0)
    return {
      title: document.querySelector('.calendar__title')?.textContent ?? null,
      weekdays: Array.from(document.querySelectorAll('.calendar__weekday')).map((node) => node.textContent),
      cells: grid.length,
      firstCell: grid[0]?.textContent ?? null,
      lastCell: grid[grid.length - 1]?.textContent ?? null,
      outsideCount: grid.filter((cell) => cell.hasAttribute('data-outside')).length,
      todayCount: grid.filter((cell) => cell.hasAttribute('data-today')).length,
      daysWithItems: withItems,
      source: document.querySelector('.card__source')?.textContent ?? null,
    }
  }

  // 1) 新建日历
  const newButton = Array.from(document.querySelectorAll('.app__action')).find((button) =>
    button.textContent.includes('＋ 新建'),
  )
  newButton.click()
  await sleep(800)
  const item = Array.from(document.querySelectorAll('.chooser__item')).find(
    (button) => button.querySelector('.chooser__name')?.textContent === '日历',
  )
  if (!item) return JSON.stringify({ error: '新建目录里没有「日历」' })
  item.click()
  await sleep(1000)

  const editor = document.querySelector('dialog.editor:not(.chooser)')
  const eyebrow = editor?.querySelector('.editor__eyebrow')?.textContent ?? null
  Array.from(editor.querySelectorAll('.editor__button'))
    .find((button) => button.textContent.includes('保存'))
    .click()
  await sleep(1800)

  const october = snapshot()

  // 2) 上个月
  const prev = document.querySelector('.calendar__button[aria-label="上个月"]')
  prev.click()
  await sleep(1200)
  const september = snapshot()

  // 3) 回到本月，再下个月
  Array.from(document.querySelectorAll('.calendar__button'))
    .find((button) => button.textContent.includes('本月'))
    .click()
  await sleep(1200)
  const backToThisMonth = snapshot()

  const next = document.querySelector('.calendar__button[aria-label="下个月"]')
  next.click()
  await sleep(1200)
  const november = snapshot()

  return JSON.stringify({ eyebrow, october, september, backToThisMonth, november }, null, 1)
})()
