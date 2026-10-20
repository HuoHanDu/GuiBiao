// 开发期探针（M6′ P2 准备）：把"本月已用 23% + 进度条"用**4 块原子**拼成一张复合卡片
(async () => {
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
  const shell = await import('/src/shell/tauri.ts')
  const api = window.__gbApi
  const reload = () =>
    Array.from(document.querySelectorAll('button')).find((node) =>
      (node.textContent ?? '').includes('重新读一次'),
    )

  const definition = {
    id: 'stack-atomic-demo',
    type: 'stack',
    title: '订阅用量（原子拼装）',
    version: 1,
    props: {
      children: [
        {
          id: 'label',
          kind: 'text',
          box: { x: 3, y: 4, w: 60, h: 14 },
          props: { text: '本月已用' },
          data: [],
        },
        {
          id: 'percent',
          kind: 'value',
          box: { x: 3, y: 20, w: 60, h: 26 },
          props: { unit: '%', digits: 0, size: 'lg', tone: 'accent' },
          data: [{ kind: 'expr', source: 'round(7 * 100 / 30)', unit: '' }],
        },
        {
          id: 'bar',
          kind: 'bar',
          box: { x: 3, y: 50, w: 94, h: 12 },
          props: { max: 30, tone: 'accent', thickness: 10, showValue: 'right' },
          data: [{ kind: 'expr', source: '7' }],
        },
        {
          id: 'source',
          kind: 'text',
          box: { x: 3, y: 66, w: 94, h: 12 },
          props: { text: '来源：本地表 task' },
          data: [],
        },
      ],
    },
    data: [],
  }

  await shell.writeStoredDefinition(JSON.stringify(definition))
  reload()?.click()
  await sleep(900)

  if (!api.getPanel('stack-atomic-demo')) {
    api.addPanel({ id: 'stack-atomic-demo', component: 'stack', title: '订阅用量（原子拼装）' })
  }
  await sleep(2200)

  const host = api.getPanel('stack-atomic-demo')?.group.element
  const cells = Array.from(host?.querySelectorAll('.stack__cell') ?? [])
  return JSON.stringify(
    {
      cells: cells.length,
      numbers: Array.from(host?.querySelectorAll('.atomic__number') ?? []).map((n) => n.textContent),
      barPercent: host?.querySelector('.atomic__right')?.textContent ?? null,
      barFillWidth: host?.querySelector('.atomic__fill')?.getAttribute('style') ?? null,
      text: host?.textContent?.replace(/\s+/g, ' ').slice(0, 120),
    },
    null,
    1,
  )
})()
