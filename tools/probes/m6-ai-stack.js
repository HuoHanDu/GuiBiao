// 验收（M6′）：AI 直接生成一张复合卡片（圆环 + 进度条 + 数字），走完整链路
(async () => {
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
  const api = window.__gbApi
  const shell = await import('/src/shell/tauri.ts')

  const prompt =
    '给我做一张复合卡片，标题「Netflix 用量」：左边一个圆环显示已用百分比（本月已用 7 天，一共 30 天），' +
    '右边一个进度条显示同样的比例（满格 30），下面一个数字显示「还剩 23 天」。'

  const before = api.panels.map((panel) => panel.id)

  // 打开「✦ 提案」
  Array.from(document.querySelectorAll('.rail__item--action'))
    .find((node) => node.getAttribute('aria-label') === '提案')
    ?.click()
  await sleep(900)
  const dialog = document.querySelector('dialog[aria-label="变更卡片"]')
  if (!dialog) return JSON.stringify({ error: '提案对话框没打开' })

  const input = dialog.querySelector('#ai-prompt')
  const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
  setter.call(input, prompt)
  input.dispatchEvent(new Event('input', { bubbles: true }))
  await sleep(300)

  Array.from(dialog.querySelectorAll('.editor__button'))
    .find((node) => node.textContent.includes('让 AI 写一份提案'))
    ?.click()

  let review = null
  for (let attempt = 0; attempt < 60; attempt += 1) {
    await sleep(500)
    const headline = dialog.querySelector('.editor__value')?.textContent
    const problem = dialog.querySelector('.editor__problem')?.textContent
    if (headline || problem) {
      review = {
        headline: headline?.trim() ?? null,
        rows: Array.from(dialog.querySelectorAll('.change__row')).map((row) =>
          row.textContent?.replace(/\s+/g, ' ').trim(),
        ),
        problem: problem ?? null,
      }
      break
    }
  }

  const confirm = Array.from(dialog.querySelectorAll('.editor__button')).find((node) =>
    node.textContent.includes('确认，创建这张卡'),
  )
  confirm?.click()
  await sleep(2500)

  const after = api.panels.map((panel) => panel.id)
  const createdId = after.find((id) => !before.includes(id)) ?? null
  const host = createdId === null ? null : api.getPanel(createdId)?.group.element

  const definitions = (await shell.loadDefinitions()).map((raw) => JSON.parse(raw))
  const created = definitions.find((definition) => definition.id === createdId) ?? null

  return JSON.stringify(
    {
      review,
      created: {
        id: createdId,
        type: created?.type ?? null,
        childKinds: created?.props?.children?.map((child) => child.kind) ?? null,
        childCount: created?.props?.children?.length ?? null,
      },
      rendered: {
        ringText: host?.querySelector('.chart--ring text')?.textContent ?? null,
        barPercent: host?.querySelector('.atomic__right')?.textContent ?? null,
        numbers: host?.querySelector('.atomic__number')?.textContent ?? null,
        cells: host?.querySelectorAll('.stack__cell').length ?? 0,
      },
    },
    null,
    1,
  )
})()
