// 开发期探针：走一遍**变更卡片**（M3′）——
//   ① 粘贴一份"新建列表卡"的提案 → 检查 → 看 diff → **确认前先确认没写库**
//   ② 确认 → 卡片出现、库里有、格子存在
//   ③ 再提案"改这张卡的标签" → 应当只有 1 处差异 → 确认 → 标签变了
//   ④ 收尾：删掉这张测试卡（软删除 + 关格子），不给你留垃圾
(async () => {
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
  const store = await import('/src/ui/state.ts')
  const shell = await import('/src/shell/tauri.ts')
  const api = window.__gbApi

  const countDefs = () => Object.keys(store.useInstanceStore.getState().definitions).length
  const setText = (element, value) => {
    const setter = Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value').set
    setter.call(element, value)
    element.dispatchEvent(new Event('input', { bubbles: true }))
  }
  const openProposal = async () => {
    Array.from(document.querySelectorAll('.app__action'))
      .find((node) => node.textContent.includes('✦ 提案'))
      .click()
    await sleep(700)
    return document.querySelector('dialog[aria-label="变更卡片"]')
  }
  const readDiff = (dialog) => ({
    eyebrow: dialog.querySelector('.editor__eyebrow')?.textContent,
    headline: dialog.querySelector('.editor__value')?.textContent?.trim(),
    groups: Array.from(dialog.querySelectorAll('.change__group')).map((group) => ({
      title: group.querySelector('.change__groupTitle')?.textContent,
      rows: Array.from(group.querySelectorAll('.change__row')).map((row) => ({
        label: row.querySelector('.change__label')?.textContent,
        from: row.querySelector('.change__from')?.textContent,
        to: row.querySelector('.change__to')?.textContent,
      })),
    })),
    buttons: Array.from(dialog.querySelectorAll('.editor__button')).map((node) => ({
      text: node.textContent.trim(),
      disabled: node.disabled,
    })),
    problems: Array.from(dialog.querySelectorAll('.editor__problem')).map((node) => node.textContent),
  })

  const TEST_ID = 'list-proposal-test'
  const createProposal = JSON.stringify({
    id: TEST_ID,
    type: 'list',
    title: '提案建出来的清单',
    props: { label: '我提的待办', titleColumn: 'title', metaColumn: 'due_at_us' },
    data: [{ kind: 'query', table: 'task', filter: 'open', orderBy: 'due_at_us', limit: 8 }],
    version: 1,
  })

  const before = countDefs()

  // ① 新建提案 → 检查
  let dialog = await openProposal()
  setText(dialog.querySelector('#proposal-text'), createProposal)
  await sleep(300)
  Array.from(dialog.querySelectorAll('.editor__button'))
    .find((node) => node.textContent.trim() === '检查提案')
    .click()
  await sleep(600)
  const createReview = readDiff(dialog)
  const afterReview = countDefs() // **确认之前不该有变化**

  // ② 确认
  Array.from(dialog.querySelectorAll('.editor__button'))
    .find((node) => node.textContent.includes('确认，创建这张卡'))
    .click()
  await sleep(1500)
  const afterCreate = {
    defs: countDefs(),
    panelExists: api.getPanel(TEST_ID) !== null,
    tabs: Array.from(document.querySelectorAll('.dv-tab')).map((node) => node.textContent).slice(-3),
    inDb: (await shell.loadDefinitions()).some((raw) => raw.includes(TEST_ID)),
    dialogClosed: document.querySelector('dialog[aria-label="变更卡片"]') === null,
  }

  // ③ 改这张卡（只改标签）→ 应当只有 1 处差异
  dialog = await openProposal()
  setText(
    dialog.querySelector('#proposal-text'),
    JSON.stringify({
      id: TEST_ID,
      type: 'list',
      title: '提案建出来的清单',
      props: { label: '改过标签的待办', titleColumn: 'title', metaColumn: 'due_at_us' },
      data: [{ kind: 'query', table: 'task', filter: 'open', orderBy: 'due_at_us', limit: 8 }],
      version: 1,
    }),
  )
  await sleep(300)
  Array.from(dialog.querySelectorAll('.editor__button'))
    .find((node) => node.textContent.trim() === '检查提案')
    .click()
  await sleep(600)
  const updateReview = readDiff(dialog)

  Array.from(dialog.querySelectorAll('.editor__button'))
    .find((node) => node.textContent.includes('确认，应用改动'))
    .click()
  await sleep(1200)
  const afterUpdate = {
    label: store.useInstanceStore.getState().definitions[TEST_ID]?.props,
    panelTitle: api.getPanel(TEST_ID)?.title,
  }

  // ④ 收尾：删卡（软删除 + 关格子）
  await shell.deleteStoredDefinition(TEST_ID)
  api.getPanel(TEST_ID)?.api.close()
  await sleep(500)
  store.useInstanceStore.getState().remove(TEST_ID)
  await sleep(300)

  return JSON.stringify(
    {
      before,
      createReview,
      afterReview,
      afterCreate,
      updateReview,
      afterUpdate,
      afterCleanup: { defs: countDefs(), panel: api.getPanel(TEST_ID) !== null },
    },
    null,
    1,
  )
})()
