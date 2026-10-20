// 验收（续）：确认创建后读库，看模型实际写了什么取数
(async () => {
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
  const api = window.__gbApi
  const shell = await import('/src/shell/tauri.ts')
  const before = new Set(api.panels.map((panel) => panel.id))

  Array.from(document.querySelectorAll('.rail__item--action'))
    .find((node) => node.getAttribute('aria-label') === '提案')
    ?.click()
  await sleep(900)
  const dialog = document.querySelector('dialog[aria-label="变更卡片"]')
  if (!dialog) return JSON.stringify({ error: '提案对话框没打开' })

  const input = dialog.querySelector('#ai-prompt')
  const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
  setter.call(input, '给我做一张卡片：一个数字显示「还没完成的待办有几条」，一个进度条显示「占全部待办的比例」。')
  input.dispatchEvent(new Event('input', { bubbles: true }))
  await sleep(300)
  Array.from(dialog.querySelectorAll('.editor__button'))
    .find((node) => node.textContent.includes('让 AI 写一份提案'))
    ?.click()

  for (let attempt = 0; attempt < 70; attempt += 1) {
    await sleep(500)
    if (dialog.querySelector('.editor__value') || dialog.querySelector('.editor__problem')) break
  }
  Array.from(dialog.querySelectorAll('.editor__button'))
    .find((node) => node.textContent.includes('确认'))
    ?.click()
  await sleep(2500)

  const created = api.panels.map((panel) => panel.id).find((id) => !before.has(id)) ?? null
  const definitions = (await shell.loadDefinitions()).map((raw) => JSON.parse(raw))
  const definition = definitions.find((item) => item.id === created) ?? null

  return JSON.stringify(
    {
      卡片: created,
      类型: definition?.type ?? null,
      每块的取数: (definition?.props?.children ?? definition?.data ?? []).map((child) => ({
        kind: child.kind ?? null,
        data: child.data ?? null,
      })),
    },
    null,
    1,
  )
})()
