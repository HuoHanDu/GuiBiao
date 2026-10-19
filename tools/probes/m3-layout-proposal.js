// 开发期探针：布局提案的完整回路（AI 挪格子 → 确认 → 布局树变化 → 再挪回来）
(async () => {
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
  const outline = (node, depth = 0) => {
    if (!node) return []
    const pad = '  '.repeat(depth)
    if (node.type === 'leaf') {
      return [`${pad}leaf size=${Math.round(node.size)} views=[${(node.data?.views ?? []).join(',')}]`]
    }
    const lines = [`${pad}branch size=${Math.round(node.size)}`]
    for (const child of node.data ?? []) lines.push(...outline(child, depth + 1))
    return lines
  }
  const api = window.__gbApi
  const tree = () => outline(api.toJSON().grid.root)
  /** 真实几何：比布局树可靠（树的 size 在不同层级含义不同，我读错过一次）。 */
  const geom = () =>
    api.panels
      .map((panel) => {
        const rect = panel.group.element.getBoundingClientRect()
        return `${panel.id} @${Math.round(rect.x)},${Math.round(rect.y)} ${Math.round(rect.width)}x${Math.round(rect.height)}`
      })
      .sort()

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
      if (dialog.querySelector('.editor__value')) {
        return {
          headline: dialog.querySelector('.editor__value')?.textContent?.trim(),
          rows: Array.from(dialog.querySelectorAll('.change__row')).map((row) => row.textContent),
          problems: Array.from(dialog.querySelectorAll('.editor__problem')).map((n) => n.textContent),
        }
      }
      const problem = dialog.querySelector('.editor__problem')
      if (problem) return { error: problem.textContent }
    }
    return { error: '等超时了' }
  }
  const confirm = async (dialog) => {
    const button = Array.from(dialog.querySelectorAll('.editor__button')).find((node) =>
      node.textContent.includes('确认，执行'),
    )
    if (!button) return { clicked: false }
    button.click()
    await sleep(1200)
    return { clicked: true, closed: document.querySelector('dialog[aria-label="变更卡片"]') === null }
  }

  const before = { tree: tree(), geom: geom() }

  // ① 让 AI 把「清单」挪到「功能 · AI」右边
  let dialog = await openProposal()
  const first = await askAi(dialog, '把「清单」挪到「功能 · AI」的右边')
  const firstConfirm = first.headline ? await confirm(dialog) : null
  const after = { tree: tree(), geom: geom() }

  // ② 挪回来：清单放到「今天」下面
  dialog = await openProposal()
  const second = await askAi(dialog, '把「清单」挪回「今天」的下面')
  const secondConfirm = second.headline ? await confirm(dialog) : null
  const reverted = { tree: tree(), geom: geom() }

  return JSON.stringify(
    { before, first, firstConfirm, after, second, secondConfirm, reverted },
    null,
    1,
  )
})()
