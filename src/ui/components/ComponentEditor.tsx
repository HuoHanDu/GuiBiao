import { useEffect, useRef, useState } from 'react'
import type { ButtonAction, CountableTable, ComponentDefinition, DataBinding } from '../../core/component'
import {
  BUTTON_ACTIONS,
  BUTTON_ACTION_LABELS,
  DEFINITION_FAILURE_TEXT,
  EXPR_MAX_LENGTH,
  CARD_ALIGNS,
  CARD_BACKGROUNDS,
  CARD_OPACITIES,
  CARD_APPEARANCE_LABELS,
  CARD_FONTS,
  CARD_ZOOMS,
  FILTER_LABELS,
  QUERY_MAX_LIMIT,
  parseDefinition,
} from '../../core/component'
import { evaluateExpression, typeName } from '../../core/expr'
import { useInstanceStore } from '../state'
import { BINDING_FIELDS, CATALOG, knownComponentNames } from './registry'
import type { CardType, FieldKey, FieldSpec } from './registry'
import './ComponentEditor.css'

/**
 * 「添加/编辑组件」入口（M1′，规格 §17 D-107 记下的"最烦的一件事"）。
 *
 * 它是**按目录声明工作**的：要显示哪些字段，由 `CATALOG[type].fields` 与
 * `BINDING_FIELDS[kind]` 决定；加一种组件类型不用改这个文件。
 * 底下那条**实时读数**是第 6 步求值器变成的"手感"：写表达式时当场算值或报人话错误。
 *
 * 用原生 `<dialog>`：焦点管理、Esc 关闭、背景遮罩都是浏览器自带的（V-4 键盘可达）。
 */

const KIND_LABELS: Record<DataBinding['kind'], string> = {
  static: '静态值',
  count: '本地表行数',
  sum: '某一列求和',
  ratio: '占比（两个行数相除）',
  'days-until': '距离某个日期',
  expr: '表达式',
  query: '一份查询（若干行）',
}

const TABLES: CountableTable[] = ['area', 'task', 'event', 'component']

/** 表单草稿：所有字段都先当成字符串（保存时才转成值）。 */
type Draft = {
  title: string
  label: string
  text: string
  max: string
  maxPerDay: string
  unit: string
  staticValue: string
  table: CountableTable
  date: string
  source: string
  kind: DataBinding['kind']
  // ── query 专有 ──
  filter: string
  orderBy: string
  descending: boolean
  limit: string
  /** 按哪一列开时间窗（日历用）；空 = 不开窗 */
  rangeColumn: string
  /** 按钮的动作（只在 button 类型上有用） */
  action: string
  // ── list 专有（props） ──
  titleColumn: string
  metaColumn: string
  emptyText: string
  // ── sandbox 专有（props） ──
  html: string
  css: string
  // ── 外观（跨类型通用，存进 definition.style） ──
  /** 原子件「数字」的小数位 */
  digits: string
  /** 饼图按哪列分类 */
  groupColumn: string
  // ── 求和取数的列名 ──
  column: string
  // ── 占比取数的两端 ──
  ratioNumTable: string
  ratioNumFilter: string
  ratioDenTable: string
  ratioDenFilter: string
  /** 外观：卡片背景（语义名）与透明度 */
  background: string
  opacity: string
  zoom: string
  align: string
  font: string
}

function draftFrom(definition: ComponentDefinition, type: CardType): Draft {
  const props = definition.props as Record<string, unknown>
  const style = definition.style ?? {}
  const binding = definition.data[0]
  const spec = CATALOG[type]
  const fallbackKind = spec.bindingKinds[0] ?? 'static'

  const base: Draft = {
    title: definition.title ?? spec.title,
    label: typeof props.label === 'string' ? props.label : '',
    text: typeof props.text === 'string' ? props.text : '',
    max: String(typeof props.max === 'number' ? props.max : 100),
    maxPerDay: String(typeof props.maxPerDay === 'number' ? props.maxPerDay : 2),
    unit: '',
    staticValue: '0',
    table: 'task',
    date: '',
    source: '',
    kind: binding?.kind ?? fallbackKind,
    filter: 'all',
    orderBy: '',
    descending: false,
    limit: '20',
    rangeColumn: '',
    titleColumn: typeof props.titleColumn === 'string' ? props.titleColumn : '',
    metaColumn: typeof props.metaColumn === 'string' ? props.metaColumn : '',
    html: typeof props.html === 'string' ? props.html : '',
    css: typeof props.css === 'string' ? props.css : '',
    digits: String(typeof props.digits === 'number' ? props.digits : 0),
    groupColumn: typeof props.groupColumn === 'string' ? props.groupColumn : '',
    column: binding?.kind === 'sum' ? binding.column : '',
    ratioNumTable: binding?.kind === 'ratio' ? binding.numerator.table : 'task',
    ratioNumFilter: binding?.kind === 'ratio' ? (binding.numerator.filter ?? 'open') : 'open',
    ratioDenTable: binding?.kind === 'ratio' ? binding.denominator.table : 'task',
    ratioDenFilter: binding?.kind === 'ratio' ? (binding.denominator.filter ?? 'all') : 'all',
    background: typeof style.background === 'string' ? style.background : 'none',
    opacity: typeof style.opacity === 'string' ? style.opacity : '1',
    zoom: typeof style.zoom === 'string' && style.zoom !== '' ? style.zoom : '1',
    align: typeof style.align === 'string' ? style.align : 'left',
    font: typeof style.font === 'string' ? style.font : 'body',
    emptyText: typeof props.emptyText === 'string' ? props.emptyText : '',
    // 按钮的动作存在 props 里；草稿只记 kind
    action:
      typeof props.action === 'object' && props.action !== null && 'kind' in props.action
        ? String((props.action as { kind: unknown }).kind)
        : BUTTON_ACTIONS[0],
  }

  switch (binding?.kind) {
    case 'static':
      return { ...base, unit: binding.unit ?? '', staticValue: String(binding.value) }
    case 'count':
      return { ...base, table: binding.table }
    case 'sum':
      return {
        ...base,
        table: binding.table,
        column: binding.column,
        filter: binding.filter ?? 'all',
      }
    case 'ratio':
      // 把两端读回草稿（编辑器里改的就是这四个框）
      return {
        ...base,
        ratioNumTable: binding.numerator.table,
        ratioNumFilter: binding.numerator.filter ?? 'all',
        ratioDenTable: binding.denominator.table,
        ratioDenFilter: binding.denominator.filter ?? 'all',
      }
    case 'days-until':
      return { ...base, unit: '天', date: binding.date }
    case 'expr':
      return { ...base, unit: binding.unit ?? '', source: binding.source }
    case 'query':
      return {
        ...base,
        table: binding.table,
        filter: binding.filter ?? 'all',
        orderBy: binding.orderBy ?? '',
        descending: binding.descending === true,
        limit: String(binding.limit ?? 20),
        rangeColumn: binding.rangeColumn ?? '',
      }
    default:
      return base
  }
}

/** 把表单里的字符串转回取数声明。`error` 表示还差东西没填。 */
function bindingFrom(draft: Draft): DataBinding | { error: string } {
  switch (draft.kind) {
    case 'static': {
      const parsed = Number(draft.staticValue)
      if (draft.staticValue.trim() === '' || Number.isNaN(parsed)) return { error: '静态值要填个数字' }
      return { kind: 'static', value: parsed, ...(draft.unit ? { unit: draft.unit } : {}) }
    }
    case 'count':
      return { kind: 'count', table: draft.table }
    case 'sum': {
      // 求和必须选到具体一列；列名对不对由 Rust 的表结构白名单最终裁决
      if (draft.column.trim() === '') return { error: '求和要选一列（只支持数值列）' }
      return {
        kind: 'sum',
        table: draft.table as CountableTable,
        column: draft.column,
        ...(draft.filter !== '' && draft.filter !== 'all' ? { filter: draft.filter } : {}),
      }
    }
    case 'ratio': {
      // 两端各是一条"数行数"；过滤为 all 时干脆不写（保持定义干净）
      const numerator = {
        table: draft.ratioNumTable as CountableTable,
        ...(draft.ratioNumFilter !== 'all' ? { filter: draft.ratioNumFilter } : {}),
      }
      const denominator = {
        table: draft.ratioDenTable as CountableTable,
        ...(draft.ratioDenFilter !== 'all' ? { filter: draft.ratioDenFilter } : {}),
      }
      return { kind: 'ratio', numerator, denominator }
    }
    case 'days-until':
      if (draft.date.trim() === '') return { error: '日期要填，形如 2026-12-26' }
      return { kind: 'days-until', date: draft.date }
    case 'expr':
      if (draft.source.trim() === '') return { error: '表达式不能是空的' }
      if (draft.source.length > EXPR_MAX_LENGTH) {
        return { error: `表达式太长了（上限 ${EXPR_MAX_LENGTH} 字）` }
      }
      return { kind: 'expr', source: draft.source, ...(draft.unit ? { unit: draft.unit } : {}) }
    case 'query': {
      const limit = Number(draft.limit)
      if (!Number.isInteger(limit) || limit < 1 || limit > QUERY_MAX_LIMIT) {
        return { error: `最多几行要填 1–${QUERY_MAX_LIMIT} 的整数` }
      }
      return {
        kind: 'query',
        table: draft.table,
        ...(draft.filter !== '' && draft.filter !== 'all' ? { filter: draft.filter } : {}),
        ...(draft.orderBy !== '' ? { orderBy: draft.orderBy } : {}),
        ...(draft.descending ? { descending: true } : {}),
        limit,
        // 开窗列（日历用）：草稿里认识它，保存时才不会把它丢掉
        ...(draft.rangeColumn !== '' ? { rangeColumn: draft.rangeColumn } : {}),
      }
    }
  }
}

/** 每种类型的 props 怎么组装（类型专有的那一点点，其余都是声明式的）。 */
function propsFrom(type: CardType, draft: Draft): Record<string, unknown> {
  switch (type) {
    case 'metric':
      return { label: draft.label.trim() }
    case 'progress':
      return { label: draft.label.trim(), max: Number(draft.max) > 0 ? Number(draft.max) : 100 }
    case 'countdown':
      return { label: draft.label.trim() }
    case 'list':
      return {
        label: draft.label.trim(),
        ...(draft.titleColumn !== '' ? { titleColumn: draft.titleColumn } : {}),
        ...(draft.metaColumn !== '' ? { metaColumn: draft.metaColumn } : {}),
        ...(draft.emptyText !== '' ? { emptyText: draft.emptyText } : {}),
      }
    case 'table':
      return {
        label: draft.label.trim(),
        ...(draft.emptyText !== '' ? { emptyText: draft.emptyText } : {}),
      }
    case 'calendar':
      return {
        label: draft.label.trim(),
        ...(Number(draft.maxPerDay) > 0 ? { maxPerDay: Number(draft.maxPerDay) } : {}),
      }
    case 'button':
      return {
        label: draft.label.trim(),
        // 动作也是数据：只允许 core 里列出的几种，编辑器不造新的
        action: { kind: (draft.action || BUTTON_ACTIONS[0]) as ButtonAction['kind'] },
      }
    case 'text':
      return { text: draft.text }
    case 'sandbox':
      return {
        html: draft.html,
        ...(draft.css.trim() === '' ? {} : { css: draft.css }),
      }
    case 'stack':
      // 复合卡片有自己的编辑器（StackEditor），不走这条通用表单——
      // 目录里 `editable: false` 就是为此。返回空对象而不是抛错：
      // 万一哪天放开，保存路径也不该崩。
      return {}
    case 'value':
      return {
        ...(draft.unit.trim() === '' ? {} : { unit: draft.unit.trim() }),
        digits: Number(draft.digits) >= 0 ? Number(draft.digits) : 0,
      }
    case 'bar':
      return { max: Number(draft.max) > 0 ? Number(draft.max) : 100 }
    case 'ring':
      return {
        max: Number(draft.max) > 0 ? Number(draft.max) : 100,
        ...(draft.unit.trim() === '' ? {} : { unit: draft.unit.trim() }),
      }
    case 'pie':
      return { ...(draft.groupColumn !== '' ? { groupColumn: draft.groupColumn } : {}) }
  }
}

/** 一个字段控件（长什么样由目录里的 `control` 决定）。 */
function FieldControl({
  field,
  draft,
  onChange,
}: {
  field: FieldSpec
  draft: Draft
  onChange: (key: FieldKey, value: string) => void
}) {
  const schema = useInstanceStore((state) => state.schema)
  const id = `editor-${field.key}`
  const value = String(draft[field.key as keyof Draft] ?? '')
  const placeholder = 'placeholder' in field ? field.placeholder : undefined

  // 列 / 过滤的选项来自 Rust 的 table_schema（当前表）——前端不自己编列名
  const tableInfo = schema?.[draft.table]

  return (
    <>
      <label className="editor__label" htmlFor={id}>
        {field.label}
      </label>
      {field.control === 'select' ? (
        <select
          id={id}
          className="editor__input"
          value={value}
          onChange={(event) => onChange(field.key, event.target.value)}
        >
          {field.options.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      ) : field.control === 'long-text' ? (
        <textarea
          id={id}
          className="editor__input editor__input--long"
          placeholder={placeholder}
          value={value}
          onChange={(event) => onChange(field.key, event.target.value)}
        />
      ) : field.control === 'select-table' ? (
        <select
          id={id}
          className="editor__input"
          value={String(draft.table)}
          onChange={(event) => onChange(field.key, event.target.value)}
        >
          {TABLES.map((table) => (
            <option key={table} value={table}>
              {table}
            </option>
          ))}
        </select>
      ) : field.control === 'select-column' ? (
        <select
          id={id}
          className="editor__input"
          value={value}
          onChange={(event) => onChange(field.key, event.target.value)}
        >
          <option value="">{field.optional === true ? '（不指定）' : '（选一列）'}</option>
          {(tableInfo?.columns ?? []).map((column) => (
            <option key={column.name} value={column.name}>
              {column.name}
              {column.kind === 'time' ? '（时间）' : ''}
            </option>
          ))}
        </select>
      ) : field.control === 'select-filter' ? (
        <select
          id={id}
          className="editor__input"
          value={draft.filter}
          onChange={(event) => onChange(field.key, event.target.value)}
        >
          {(tableInfo?.filters ?? ['all']).map((filter) => (
            <option key={filter} value={filter}>
              {FILTER_LABELS[filter] ?? filter}
            </option>
          ))}
        </select>
      ) : field.control === 'select-action' ? (
        <select
          id={id}
          className="editor__input"
          value={draft.action}
          onChange={(event) => onChange(field.key, event.target.value)}
        >
          {BUTTON_ACTIONS.map((kind) => (
            <option key={kind} value={kind}>
              {BUTTON_ACTION_LABELS[kind]}
            </option>
          ))}
        </select>
      ) : field.control === 'switch' ? (
        <label className="editor__switch">
          <input
            id={id}
            type="checkbox"
            checked={draft.descending}
            onChange={(event) => onChange(field.key, event.target.checked ? 'true' : 'false')}
          />
          <span>{draft.descending ? '是' : '否'}</span>
        </label>
      ) : field.control === 'select-kind' ? (
        <select
          id={id}
          className="editor__input"
          value={draft.kind}
          onChange={(event) => onChange(field.key, event.target.value)}
        >
          {field.allowed.map((kind) => (
            <option key={kind} value={kind}>
              {KIND_LABELS[kind]}
            </option>
          ))}
        </select>
      ) : (
        <input
          id={id}
          className={`editor__input${field.control === 'number' || field.key === 'source' ? ' editor__input--code' : ''}`}
          inputMode={field.control === 'number' ? 'decimal' : undefined}
          placeholder={placeholder}
          value={value}
          onChange={(event) => onChange(field.key, event.target.value)}
        />
      )}
    </>
  )
}

export function ComponentEditor({
  definitionId,
  onClose,
  onSaved,
  onDeleted,
}: {
  definitionId: string
  onClose: () => void
  /** 存好之后：外壳要把格子的标签文字也跟着改 */
  onSaved: (definition: ComponentDefinition) => void
  /** 删掉之后：外壳要把这个格子也关掉 */
  onDeleted: (id: string) => void
}) {
  const definition = useInstanceStore((state) => state.definitions[definitionId])
  const upsert = useInstanceStore((state) => state.upsert)
  const remove = useInstanceStore((state) => state.remove)

  const dialogRef = useRef<HTMLDialogElement | null>(null)
  const [draft, setDraft] = useState<Draft | null>(null)
  const [message, setMessage] = useState<string | null>(null)

  const type = definition?.type as CardType | undefined
  const spec = type !== undefined ? CATALOG[type] : undefined

  // 打开时把定义抄进草稿（编辑的是副本，点保存才写回去）
  useEffect(() => {
    if (definition && type !== undefined && CATALOG[type] !== undefined) {
      setDraft(draftFrom(definition, type))
      setMessage(null)
    }
  }, [definitionId, definition, type])

  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return
    // Esc 或点遮罩由浏览器触发 close 事件——统一从这里收口
    const handleClose = () => onClose()
    dialog.addEventListener('close', handleClose)
    return () => dialog.removeEventListener('close', handleClose)
  }, [onClose])

  if (!definition || spec === undefined) {
    // 定义没了（比如刚被删掉），或这个类型不是卡片：这个面板自己关掉
    return null
  }

  // 收窄过的别名：闭包（save 等）里 TS 不认上面那个判断，用这个常量就没事
  const cardSpec = spec

  const live =
    draft !== null && cardSpec.usesBinding && draft.kind === 'expr' && draft.source.trim() !== ''
      ? evaluateExpression(draft.source)
      : null

  const update = (key: FieldKey, value: string) => {
    if (draft === null) return

    if (key === 'kind') {
      setDraft({ ...draft, kind: value as DataBinding['kind'] })
      return
    }
    if (key === 'descending') {
      setDraft({ ...draft, descending: value === 'true' })
      return
    }
    if (key === 'table') {
      // 换表之后，原来选的列/过滤在这张表上可能不存在——清掉，让用户重新选。
      // （不清也能存，但取数会报"没有这一列"；不如当场把选项清空。）
      setDraft({
        ...draft,
        table: value as CountableTable,
        orderBy: '',
        titleColumn: '',
        metaColumn: '',
        filter: 'all',
      })
      return
    }
    setDraft({ ...draft, [key]: value })
  }

  function save() {
    if (draft === null) return

    let data: DataBinding[] = []
    if (cardSpec.usesBinding) {
      const binding = bindingFrom(draft)
      if ('error' in binding) {
        setMessage(binding.error)
        return
      }
      data = [binding]
    }

    const appearance: Record<string, string> = {}
    if (draft.zoom !== '1') appearance.zoom = draft.zoom
    if (draft.align !== 'left') appearance.align = draft.align
    if (draft.font !== 'body') appearance.font = draft.font
    if (draft.background !== 'none') appearance.background = draft.background
    if (draft.opacity !== '1') appearance.opacity = draft.opacity

    const next: ComponentDefinition = {
      ...definition,
      title: draft.title.trim() === '' ? cardSpec.title : draft.title.trim(),
      props: propsFrom(cardSpec.type, draft),
      data,
      // 全是默认值就把 style 整段去掉：定义越干净，diff 越好读
      ...(Object.keys(appearance).length > 0 ? { style: appearance } : { style: undefined }),
    }

    // 落库前**再过一遍 core 的校验**——它是定义格式的唯一裁判
    const checked = parseDefinition(JSON.stringify(next), knownComponentNames())
    if (!checked.ok) {
      setMessage(DEFINITION_FAILURE_TEXT[checked.reason])
      return
    }

    upsert(checked.definition)
    onSaved(checked.definition)
    onClose()
  }

  function removeCard() {
    remove(definition.id)
    onDeleted(definition.id)
  }

  /** 外观三个旋钮（跨类型通用，不进 CATALOG.fields，因为每种卡都该有） */
  const appearanceFields = {
    zoom: {
      control: 'select',
      key: 'zoom',
      label: '整体大小（连卡片内部一起缩放）',
      options: CARD_ZOOMS.map((zoom) => ({ value: zoom, label: CARD_APPEARANCE_LABELS.zoom[zoom] })),
    } satisfies FieldSpec,
    align: {
      control: 'select',
      key: 'align',
      label: '文字对齐',
      options: CARD_ALIGNS.map((align) => ({ value: align, label: CARD_APPEARANCE_LABELS.align[align] })),
    } satisfies FieldSpec,
    font: {
      control: 'select',
      key: 'font',
      label: '字体',
      options: CARD_FONTS.map((font) => ({ value: font, label: CARD_APPEARANCE_LABELS.font[font] })),
    } satisfies FieldSpec,
    background: {
      control: 'select',
      key: 'background',
      label: '卡片背景',
      options: CARD_BACKGROUNDS.map((value) => ({
        value,
        label: CARD_APPEARANCE_LABELS.background[value],
      })),
    } satisfies FieldSpec,
    opacity: {
      control: 'select',
      key: 'opacity',
      label: '透明度（整张卡，含内容）',
      options: CARD_OPACITIES.map((value) => ({
        value,
        label: CARD_APPEARANCE_LABELS.opacity[value],
      })),
    } satisfies FieldSpec,
  }

  const kindField: FieldSpec = {
    control: 'select-kind',
    key: 'kind',
    label: '取数方式',
    allowed: cardSpec.bindingKinds,
  }

  return (
    <dialog
      className="editor"
      aria-label="编辑组件"
      ref={(node) => {
        dialogRef.current = node
        // 在**节点挂上来的这一刻**就打开：比"等 effect 再开"可靠（effect 可能抢在节点之前跑）
        if (node !== null && !node.open) node.showModal()
      }}
    >
      {draft !== null && (
        <div className="editor__grid">
          <p className="editor__eyebrow">
            编辑组件 · {cardSpec.title} · {definition.id}
          </p>

          {cardSpec.fields.map((field) => (
            <FieldControl key={field.key} field={field} draft={draft} onChange={update} />
          ))}

          {/* 外观：**所有卡片通用**（和类型无关的排版旋钮） */}
          <p className="chooser__section">外观（所有卡片通用）</p>
          <FieldControl field={appearanceFields.zoom} draft={draft} onChange={update} />
          <FieldControl field={appearanceFields.align} draft={draft} onChange={update} />
          <FieldControl field={appearanceFields.font} draft={draft} onChange={update} />
          <FieldControl field={appearanceFields.background} draft={draft} onChange={update} />
          <FieldControl field={appearanceFields.opacity} draft={draft} onChange={update} />

          {cardSpec.usesBinding && (
            <>
              <FieldControl field={kindField} draft={draft} onChange={update} />
              {BINDING_FIELDS[draft.kind].map((field) => (
                <FieldControl key={`binding-${field.key}`} field={field} draft={draft} onChange={update} />
              ))}
            </>
          )}

          <div className="editor__readout">
            {live === null ? (
              cardSpec.usesBinding ? (
                draft.kind === 'query' ? (
                  <span className="editor__hint">
                    查询：{draft.table} · {FILTER_LABELS[draft.filter] ?? draft.filter}
                    {draft.orderBy !== '' ? ` · 按 ${draft.orderBy}${draft.descending ? ' 倒序' : ''}` : ''}
                    {' · '}最多 {draft.limit} 行。列名与过滤由 Rust 的白名单把关，保存后卡片会显示真实行数。
                  </span>
                ) : (
                  <span className="editor__hint">
                    取数方式：{KIND_LABELS[draft.kind]}。表达式里的函数都在白名单里（想查有哪些可以看日志）。
                  </span>
                )
              ) : (
                <span className="editor__hint">这个组件不取数：内容就是上面那段文字。</span>
              )
            ) : live.ok ? (
              <span className="editor__ok">
                现在算出来：{String(live.value)}
                {typeof live.value === 'number' ? '' : `（${typeName(live.value)}，这个组件只显示数字）`}
              </span>
            ) : (
              <span className="editor__bad">{live.message}</span>
            )}
          </div>

          {message !== null && <p className="editor__problem">{message}</p>}

          <div className="editor__actions">
            <button className="editor__button editor__button--danger" type="button" onClick={removeCard}>
              删除这张卡
            </button>
            <button
              className="editor__button editor__button--primary"
              type="button"
              onClick={save}
              disabled={live !== null && !live.ok}
            >
              保存
            </button>
            <button className="editor__button" type="button" onClick={onClose}>
              取消
            </button>
          </div>
        </div>
      )}
    </dialog>
  )
}