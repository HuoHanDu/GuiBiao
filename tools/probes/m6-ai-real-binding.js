// 验收：模型是否写"真取数"（count/open、query）而不是写死 static
(async () => {
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
  const api = window.__gbApi
  const prompt =
    '给我做一张卡片：上面一个数字显示「还没完成的待办有几条」，下面一个进度条显示「占全部待办的比例」。'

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

  let rows = null
  for (let attempt = 0; attempt < 70; attempt += 1) {
    await sleep(500)
    if (dialog.querySelector('.editor__value') || dialog.querySelector('.editor__problem')) {
      rows = Array.from(dialog.querySelectorAll('.change__row')).map((row) =>
        row.textContent?.replace(/\s+/g, ' ').trim(),
      )
      break
    }
  }

  // 不确认，只看提案内容里用的是哪种取数
  const text = rows?.join('\n') ?? ''
  const hasStatic = /"kind":\s*"static"/.test(text)
  const hasCount = /"kind":\s*"count"/.test(text)
  const hasOpenFilter = /"filter":\s*"open"/.test(text)
  dialog.querySelector('.editor__button:last-of-type')?.click()

  return JSON.stringify({ rows, 用了static: hasStatic, 用了count: hasCount, 用了open过滤: hasOpenFilter }, null, 1)
})()
