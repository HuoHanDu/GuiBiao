// 开发期探针：M3′ 写提案的完整回路（自建测试待办 → AI 勾掉 → 确认 → 再取消 → 软删除）
(async () => {
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
  const tasks = await import('/src/data/tasks.ts')
  const library = await import('/src/data/library.ts')

  const TEST_TITLE = '提案写入测试：AI 勾掉我'
  const taskId = await tasks.addTask(TEST_TITLE, null)
  await sleep(400)

  const openProposal = async () => {
    Array.from(document.querySelectorAll('.rail__item--action'))
      .find((node) => node.getAttribute('aria-label') === '提案')
      .click()
    await sleep(900)
    return document.querySelector('dialog[aria-label="变更卡片"]')
  }

  const setInput = (element, value) => {
    const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
    setter.call(element, value)
    element.dispatchEvent(new Event('input', { bubbles: true }))
  }

  const askAi = async (dialog, text) => {
    setInput(dialog.querySelector('#ai-prompt'), text)
    await sleep(250)
    Array.from(dialog.querySelectorAll('.editor__button'))
      .find((node) => node.textContent.includes('让 AI 写一份提案'))
      .click()
    for (let attempt = 0; attempt < 50; attempt += 1) {
      await sleep(500)
      const headline = dialog.querySelector('.editor__value')?.textContent
      if (headline) {
        return {
          headline: headline.trim(),
          rows: Array.from(dialog.querySelectorAll('.change__row')).map((row) => ({
            label: row.querySelector('.change__label')?.textContent,
            from: row.querySelector('.change__from')?.textContent,
            to: row.querySelector('.change__to')?.textContent,
          })),
          problems: Array.from(dialog.querySelectorAll('.editor__problem')).map((n) => n.textContent),
          buttons: Array.from(dialog.querySelectorAll('.editor__button'))
            .filter((n) => !n.disabled)
            .map((n) => n.textContent.trim()),
        }
      }
      const problem = dialog.querySelector('.editor__problem')
      if (problem) return { error: problem.textContent }
    }
    return { error: '等超时了（模型没回？）' }
  }

  const confirm = async (dialog) => {
    const button = Array.from(dialog.querySelectorAll('.editor__button')).find((node) =>
      node.textContent.includes('确认，执行'),
    )
    if (!button) return { clicked: false }
    const label = button.textContent.trim()
    button.click()
    await sleep(1500)
    return { clicked: true, label, closed: document.querySelector('dialog[aria-label="变更卡片"]') === null }
  }

  const readDone = async () => {
    const snapshots = await library.loadTaskSnapshots()
    const found = snapshots.find((task) => task.id === taskId)
    return found ? { done: found.done, title: found.title } : null
  }

  // ① 让 AI 勾掉
  let dialog = await openProposal()
  const firstAsk = await askAi(dialog, `把「${TEST_TITLE}」标记成已完成`)
  const firstConfirm = firstAsk.headline ? await confirm(dialog) : null
  const afterDone = await readDone()

  // ② 再让 AI 取消勾选
  dialog = await openProposal()
  const secondAsk = await askAi(dialog, `把「${TEST_TITLE}」重新标记成未完成`)
  const secondConfirm = secondAsk.headline ? await confirm(dialog) : null
  const afterUndo = await readDone()

  // ③ 收尾：软删除测试待办
  await tasks.removeTask(taskId)
  const afterCleanup = await readDone()

  return JSON.stringify(
    {
      taskId,
      firstAsk,
      firstConfirm,
      afterDone,
      secondAsk,
      secondConfirm,
      afterUndo,
      afterCleanup,
    },
    null,
    1,
  )
})()
