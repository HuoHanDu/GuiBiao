// 开发期探针（M6′ P1）：放一张复合卡片到工作台，检查各子块是否都渲染出来
(async () => {
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
  const shell = await import('/src/shell/tauri.ts')
  const api = window.__gbApi
  const reload = () =>
    Array.from(document.querySelectorAll('button')).find((node) =>
      (node.textContent ?? '').includes('重新读一次'),
    )

  const sandboxHtml =
    '<b style="font: 600 26px var(--gb-font-display); color: var(--gb-accent)">沙箱块</b>'

  const stack = {
    id: 'stack-subscriptions',
    type: 'stack',
    title: '订阅用量',
    version: 1,
    props: {
      children: [
        {
          id: 'c1',
          kind: 'text',
          box: { x: 2, y: 2, w: 96, h: 18 },
          props: { text: 'Netflix · 本月已用 12 / 30 天' },
          data: [],
        },
        {
          id: 'c2',
          kind: 'progress',
          box: { x: 2, y: 22, w: 96, h: 26 },
          props: { label: '进度', max: 30 },
          data: [{ kind: 'count', table: 'task' }],
        },
        {
          id: 'c3',
          kind: 'metric',
          box: { x: 2, y: 50, w: 46, h: 46 },
          props: { label: '未完成待办' },
          data: [{ kind: 'count', table: 'task' }],
        },
        {
          id: 'c4',
          kind: 'sandbox',
          box: { x: 50, y: 50, w: 48, h: 46 },
          props: { html: sandboxHtml },
          data: [],
        },
      ],
    },
    data: [],
  }

  await shell.writeStoredDefinition(JSON.stringify(stack))
  reload()?.click()
  await sleep(900)

  if (!api.getPanel('stack-subscriptions')) {
    api.addPanel({ id: 'stack-subscriptions', component: 'stack', title: '订阅用量' })
  }
  await sleep(2500)

  const panel = api.getPanel('stack-subscriptions')
  const host = panel?.group.element
  const cells = Array.from(host?.querySelectorAll('.stack__cell') ?? [])
  return JSON.stringify(
    {
      panelExists: !!panel,
      cells: cells.length,
      cellBoxes: cells.map((cell) => cell.getAttribute('style')),
      childKinds: cells.map((cell) => cell.querySelector('[class*="card"]')?.className ?? '(无)'),
      iframes: host?.querySelectorAll('iframe.sandbox__frame').length ?? 0,
      error: host?.querySelector('.stack__error')?.textContent ?? null,
      text: host?.textContent?.replace(/\s+/g, ' ').slice(0, 160),
    },
    null,
    1,
  )
})()
