// 开发期探针：打开「＋ 新建」→ 选「列表」→ 报告编辑器里给出的字段与选项（不保存）。
(async () => {
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

  document.querySelector('.app__action:nth-child(1)').click() // ＋ 新建
  await sleep(700)

  const item = Array.from(document.querySelectorAll('.chooser__item')).find(
    (button) => button.querySelector('.chooser__name')?.textContent === '列表',
  )
  if (!item) return JSON.stringify({ error: '新建目录里没有「列表」' })
  item.click()
  await sleep(900)

  const editor = document.querySelector('.editor:not(.chooser)')
  return JSON.stringify({
    editorOpen: editor?.open ?? null,
    eyebrow: editor?.querySelector('.editor__eyebrow')?.textContent ?? null,
    fields: Array.from(editor?.querySelectorAll('.editor__input') ?? []).map((input) => ({
      id: input.id,
      tag: input.tagName,
      value: input.value,
    })),
    // 列下拉的选项（应该来自 Rust 的 table_schema）
    columnOptions: Array.from(editor?.querySelectorAll('#editor-titleColumn option') ?? []).map(
      (option) => option.textContent,
    ),
    filterOptions: Array.from(editor?.querySelectorAll('#editor-filter option') ?? []).map(
      (option) => option.textContent,
    ),
    readout: editor?.querySelector('.editor__readout')?.textContent ?? null,
  })
})()
