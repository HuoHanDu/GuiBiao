// 开发期探针：打开「✦ 提案」，粘一份"改现有卡片"的提案，**只检查不确认**（方便截图）。
(async () => {
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
  Array.from(document.querySelectorAll('.app__action'))
    .find((node) => node.textContent.includes('✦ 提案'))
    .click()
  await sleep(700)

  const dialog = document.querySelector('dialog[aria-label="变更卡片"]')
  const textarea = dialog.querySelector('#proposal-text')
  const setter = Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value').set
  setter.call(
    textarea,
    JSON.stringify(
      {
        id: 'list-dffd9295',
        type: 'list',
        title: '待办列表',
        props: { label: '这周要做的事', titleColumn: 'title', metaColumn: 'due_at_us' },
        data: [{ kind: 'query', table: 'task', filter: 'open', orderBy: 'priority', limit: 12 }],
        version: 1,
      },
      null,
      2,
    ),
  )
  textarea.dispatchEvent(new Event('input', { bubbles: true }))
  await sleep(300)

  Array.from(dialog.querySelectorAll('.editor__button'))
    .find((node) => node.textContent.trim() === '检查提案')
    .click()
  await sleep(700)

  return JSON.stringify({
    eyebrow: dialog.querySelector('.editor__eyebrow')?.textContent,
    headline: dialog.querySelector('.editor__value')?.textContent?.trim(),
    rows: Array.from(dialog.querySelectorAll('.change__row')).map((row) =>
      `${row.querySelector('.change__label')?.textContent}: ${row.querySelector('.change__from')?.textContent} → ${row.querySelector('.change__to')?.textContent}`,
    ),
  })
})()
