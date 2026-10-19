// 开发期探针：M3′ 的验收链路 —— 在界面上说一句话 → AI 出提案 → 看 diff → 确认 → 卡片出现。
(async () => {
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
  const store = await import('/src/ui/state.ts')
  const api = window.__gbApi
  const countDefs = () => Object.keys(store.useInstanceStore.getState().definitions).length

  const before = countDefs()

  // 打开「✦ 提案」
  Array.from(document.querySelectorAll('.titlebar__action')).find((node) => node.getAttribute('aria-label') === '提案').click()
  await sleep(700)
  const dialog = document.querySelector('dialog[aria-label="变更卡片"]')

  // 填一句话（受控输入要用原生 setter）
  const input = dialog.querySelector('#ai-prompt')
  const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
  setter.call(input, '给我加一张「这个月还剩几天」的指标卡，标签写「本月剩余」')
  input.dispatchEvent(new Event('input', { bubbles: true }))
  await sleep(300)

  // 让 AI 写提案（等它回）
  Array.from(dialog.querySelectorAll('.editor__button'))
    .find((node) => node.textContent.includes('让 AI 写一份提案'))
    .click()

  let review = null
  for (let attempt = 0; attempt < 40; attempt += 1) {
    await sleep(500)
    const headline = dialog.querySelector('.editor__value')?.textContent?.trim()
    if (headline) {
      review = {
        eyebrow: dialog.querySelector('.editor__eyebrow')?.textContent,
        headline,
        rows: Array.from(dialog.querySelectorAll('.change__row')).map((row) => ({
          label: row.querySelector('.change__label')?.textContent,
          to: row.querySelector('.change__to')?.textContent,
        })),
        problems: Array.from(dialog.querySelectorAll('.editor__problem')).map((n) =>
          n.textContent?.slice(0, 120),
        ),
      }
      break
    }
  }

  // 确认落库
  const confirmButton = Array.from(dialog.querySelectorAll('.editor__button')).find((node) =>
    node.textContent.includes('确认，创建这张卡'),
  )
  const couldConfirm = confirmButton !== undefined
  confirmButton?.click()
  await sleep(2000)

  const panels = api.panels.map((p) => p.id)
  const createdId = panels.find((id) => !Object.keys(store.useInstanceStore.getState().definitions)[0]) ?? null

  return JSON.stringify(
    {
      before,
      review,
      couldConfirm,
      after: countDefs(),
      dialogClosed: document.querySelector('dialog[aria-label="变更卡片"]') === null,
      newPanels: panels.filter((id) => id.startsWith('metric-')).slice(-3),
      tabTexts: Array.from(document.querySelectorAll('.dv-tab')).map((t) => t.textContent).slice(-4),
      visibleCard: document.querySelector('.card')?.textContent?.slice(0, 80) ?? null,
      createdId,
    },
    null,
    1,
  )
})()
