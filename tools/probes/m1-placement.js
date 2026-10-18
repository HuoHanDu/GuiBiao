// 开发期探针：三种落点各验一次（右边新开一栏 / 下面新开一行 / 堆进去），每次建完就删掉。
// 返回每一步的布局树（correct 字段：leaf 的 views 在 node.data.views）。
(async () => {
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
  const api = window.__gbApi

  const outline = (node, depth = 0) => {
    if (!node) return []
    const pad = '  '.repeat(depth)
    if (node.type === 'leaf') {
      const views = node.data?.views ?? []
      return [`${pad}leaf size=${node.size} views=[${views.join(',')}]`]
    }
    const lines = [`${pad}branch size=${node.size}`]
    for (const child of node.data ?? []) lines.push(...outline(child, depth + 1))
    return lines
  }
  const tree = () => outline(api.toJSON().grid.root)

  const setSelect = (chooser, selector, value) => {
    const element = chooser.querySelector(selector)
    const setter = Object.getOwnPropertyDescriptor(window.HTMLSelectElement.prototype, 'value').set
    setter.call(element, value)
    element.dispatchEvent(new Event('change', { bubbles: true }))
  }

  /** 新建一张文本卡（有落点），返回新面板 id */
  const createText = async (reference, way) => {
    const before = api.panels.map((panel) => panel.id)
    Array.from(document.querySelectorAll('.app__action'))
      .find((button) => button.textContent.includes('＋ 新建'))
      .click()
    await sleep(800)
    const chooser = document.querySelector('dialog.chooser')
    setSelect(chooser, '#chooser-target', reference)
    await sleep(150)
    setSelect(chooser, '#chooser-way', way)
    await sleep(250)
    const hint = chooser.querySelector('.editor__readout')?.textContent
    Array.from(chooser.querySelectorAll('.chooser__item'))
      .find((button) => button.querySelector('.chooser__name')?.textContent === '文本')
      .click()
    await sleep(1300)

    const editor = document.querySelector('dialog.editor:not(.chooser)')
    if (editor?.open) {
      Array.from(editor.querySelectorAll('.editor__button'))
        .find((button) => button.textContent.includes('取消'))
        ?.click()
      await sleep(500)
    }
    return { hint, newId: api.panels.map((p) => p.id).find((id) => !before.includes(id)) }
  }

  /** 把刚建的这张卡连定义一起删掉（走界面，软删除） */
  const removeCard = async (panelId) => {
    api.getPanel(panelId)?.api.setActive()
    await sleep(500)
    Array.from(document.querySelectorAll('.app__action'))
      .find((button) => button.textContent.includes('编辑这张卡'))
      .click()
    await sleep(800)
    const editor = document.querySelector('dialog.editor:not(.chooser)')
    Array.from(editor.querySelectorAll('.editor__button'))
      .find((button) => button.textContent.includes('删除这张卡'))
      .click()
    await sleep(1200)
  }

  const steps = []

  // ① 在「导航」右边新开一栏
  const right = await createText('nav', 'right-of')
  const afterRight = tree()
  await removeCard(right.newId)
  const afterCleanup1 = api.panels.map((p) => p.id).includes(right.newId)
  steps.push({ way: 'right-of nav', hint: right.hint, newId: right.newId, afterRight, panelStillThere: afterCleanup1 })

  // ② 在「今天」下面新开一行
  const below = await createText('today', 'below')
  const afterBelow = tree()
  await removeCard(below.newId)
  steps.push({ way: 'below today', hint: below.hint, newId: below.newId, afterBelow })

  // ③ 堆进「导航」（叠成标签页）
  const stack = await createText('nav', 'stack')
  const afterStack = tree()
  await removeCard(stack.newId)
  steps.push({ way: 'stack nav', hint: stack.hint, newId: stack.newId, afterStack })

  return JSON.stringify({ steps, panelsNow: api.panels.length }, null, 1)
})()
