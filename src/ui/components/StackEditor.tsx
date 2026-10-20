import { useEffect, useRef, useState } from 'react'
import type { PointerEvent as ReactPointerEvent } from 'react'
import { backgroundVar } from '../../core/component'
import { evaluateExpression } from '../../core/expr'
import type { ComponentDefinition } from '../../core/component'
import { STACKABLE_TYPES } from '../../core/catalog'
import type { CardType } from '../../core/catalog'
import {
  STACK_LEAF_KINDS,
  STACK_MIN_SIZE,
  createStackChild,
  parseStackChildren,
} from '../../core/stack'
import type { StackBox, StackChild } from '../../core/stack'
import { CATALOG } from './registry'
import { copyChild, readClipboard } from './stackClipboard'
import { useStackValues } from './useStackValues'
import './ComponentEditor.css'
import './StackEditor.css'

/**
 * **复合卡片的编辑器**（M6′ P2b）。
 *
 * 三栏，和 PS 一个思路：
 *   ┌──────────┬───────────────┬──────────┐
 *   │ 属性      │ 画布（所见即所得）│ 图层      │
 *   └──────────┴───────────────┴──────────┘
 *
 * 两个关键实现决定：
 *  1. **画布用百分比**：和 `core/stack.ts` 的 `box` 同一套坐标系，
 *     所以画布大小变了、卡片最终大小变了，比例都不变（不用做像素/百分比换算）。
 *  2. **吸附有两条**：5% 网格 ＋ 贴齐其他块的边/中线。拖动时把命中的那条画成参考线，
 *     不然"吸上了"用户也不知道是吸到哪儿了。
 */

/**
 * **网格按像素算，不按百分比算。**
 *
 * 为什么：画布的实际宽高比会随窗口变（`flex:1` + 窗口大小），
 * 所以"5% 宽 / 5% 高"画出来是长方形——作者一眼就看出来了。
 * 用固定的像素步长（CSS 里也是同一个数），网格在屏幕上是**真正的正方形**，
 * 而且不管窗口怎么变都保持方正。吸附时把像素换算成当前画布的百分比即可。
 */
const GRID_PX = 24
/** 吸附阈值（像素）：比网格稍微宽一点，贴边才不费劲 */
const SNAP_PX = 6
const CORNERS = ['nw', 'ne', 'sw', 'se'] as const
type Corner = (typeof CORNERS)[number]

type Guide = { axis: 'x' | 'y'; at: number }

function clamp(value: number, low: number, high: number): number {
  return Math.min(high, Math.max(low, value))
}

/** 在一根轴上找最近的吸附点：先贴别的块（更强），再贴网格。 */
function snapAxis(
  value: number,
  others: number[],
  allowEdges: number[],
  /** 网格步长（和 value 同一个单位：百分比或像素都行，看调用方怎么换算） */
  step: number,
  /** 吸附阈值（同上单位） */
  tolerance: number,
): { value: number; guide: number | null } {
  let best: { distance: number; at: number } | null = null
  for (const edge of allowEdges) {
    const distance = Math.abs(value - edge)
    if (distance <= tolerance && (best === null || distance < best.distance)) best = { distance, at: edge }
  }
  for (const edge of others) {
    const distance = Math.abs(value - edge)
    if (distance <= tolerance && (best === null || distance < best.distance)) best = { distance, at: edge }
  }
  if (best !== null) return { value: best.at, guide: best.at }
  const grid = Math.round(value / step) * step
  return { value: grid, guide: null }
}

/** 其他块的边与中线（用于吸附）。 */
function edgesOf(children: readonly StackChild[], exclude: string): number[][] {
  const xs: number[] = []
  const ys: number[] = []
  for (const child of children) {
    if (child.id === exclude) continue
    xs.push(child.box.x, child.box.x + child.box.w / 2, child.box.x + child.box.w)
    ys.push(child.box.y, child.box.y + child.box.h / 2, child.box.y + child.box.h)
  }
  return [xs, ys]
}

export function StackEditor({
  definition,
  onSave,
  onClose,
}: {
  definition: ComponentDefinition
  onSave: (next: ComponentDefinition) => void
  onClose: () => void
}) {
  const initial = parseStackChildren(
    (definition.props as { children?: unknown }).children,
  )
  const [children, setChildren] = useState<StackChild[]>(initial.ok ? initial.children : [])
  const [selectedId, setSelectedId] = useState<string | null>(
    initial.ok && initial.children[0] !== undefined ? initial.children[0].id : null,
  )
  const [guides, setGuides] = useState<Guide[]>([])
  const [dragging, setDragging] = useState(false)
  const [addKind, setAddKind] = useState<CardType>('text')
  /** 正在被拖动的图层 id（HTML5 拖放的行为状态） */
  const [draggingLayer, setDraggingLayer] = useState<string | null>(null)
  const [problem, setProblem] = useState<string | null>(null)
  /** 整张卡的外观（写进 definition.style；块级外观在每块的 child.style 里） */
  const [cardStyle, setCardStyle] = useState<Record<string, string>>(
    (definition.style as Record<string, string> | undefined) ?? {},
  )
  const dialogRef = useRef<HTMLDialogElement | null>(null)
  const canvasRef = useRef<HTMLDivElement | null>(null)
  /**
   * 撤销/重做。
   *
   * 记的是**子块数组的快照**（不是每块单独的操作日志）——因为块的数量、顺序、
   * 位置、属性都会变，快照最简单也最难出错。
   *
   * 两个刻意的细节：
   *  · **拖动只在开始时记一次**（拖动中每帧都记会瞬间塞满历史）；
   *  · 属性输入框连续输入时**节流记**（500ms 内只记一次），否则打一个字一步历史。
   */
  const [history, setHistory] = useState<StackChild[][]>([])
  const [future, setFuture] = useState<StackChild[][]>([])
  const lastPushRef = useRef(0)
  const dragRef = useRef<{
    mode: 'move' | 'resize'
    id: string
    corner?: Corner
    startX: number
    startY: number
    box: StackBox
  } | null>(null)

  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return
    const handleClose = () => onClose()
    dialog.addEventListener('close', handleClose)
    return () => dialog.removeEventListener('close', handleClose)
  }, [onClose])

  // 画布上也要用**真实数据**（P2c）：不然排版摆好了、数字却是空的
  // （和格子里显示用的是同一个 hook，所见即所得）
  const { values } = useStackValues(children)

  const selected = children.find((child) => child.id === selectedId) ?? null

  function pushHistory(): void {
    setHistory((previous) => [...previous.slice(-49), children])
    setFuture([])
    lastPushRef.current = Date.now()
  }

  /** 连续输入时别一步一条历史：500ms 内只记一次。 */
  function noteEdit(): void {
    if (Date.now() - lastPushRef.current > 500) pushHistory()
  }

  function undo(): void {
    if (history.length === 0) return
    const previous = history[history.length - 1]
    setHistory(history.slice(0, -1))
    setFuture([children, ...future])
    setChildren(previous)
    setSelectedId(previous[0]?.id ?? null)
    lastPushRef.current = 0
  }

  function redo(): void {
    if (future.length === 0) return
    const next = future[0]
    setFuture(future.slice(1))
    setHistory([...history, children])
    setChildren(next)
    setSelectedId(next[0]?.id ?? null)
    lastPushRef.current = 0
  }

  // 键盘：Ctrl/Cmd+Z 撤销，Ctrl/Cmd+Shift+Z 或 Ctrl+Y 重做
  useEffect(() => {
    const handleKey = (event: KeyboardEvent) => {
      if (!event.ctrlKey && !event.metaKey) return
      const key = event.key.toLowerCase()
      if (key === 'z' && !event.shiftKey) {
        event.preventDefault()
        undo()
      } else if ((key === 'z' && event.shiftKey) || key === 'y') {
        event.preventDefault()
        redo()
      } else if (key === 'c') {
        // 只在我们自己的画布里拦：输入框里的复制要留给系统
        const active = document.activeElement
        if (active instanceof HTMLInputElement || active instanceof HTMLTextAreaElement) return
        event.preventDefault()
        copySelected()
      } else if (key === 'v') {
        const active = document.activeElement
        if (active instanceof HTMLInputElement || active instanceof HTMLTextAreaElement) return
        event.preventDefault()
        pasteChild()
      }
    }
    window.addEventListener('keydown', handleKey)
    return () => window.removeEventListener('keydown', handleKey)
  })

  function patchChild(id: string, patch: Partial<StackChild>) {
    noteEdit()
    setChildren((previous) =>
      previous.map((child) => (child.id === id ? { ...child, ...patch } : child)),
    )
  }

  function setChildProps(id: string, key: string, value: unknown) {
    noteEdit()
    setChildren((previous) =>
      previous.map((child) =>
        child.id === id ? { ...child, props: { ...child.props, [key]: value } } : child,
      ),
    )
  }

  function setChildExpression(id: string, source: string) {
    noteEdit()
    setChildren((previous) =>
      previous.map((child) =>
        child.id === id
          ? { ...child, data: source.trim() === '' ? [] : [{ kind: 'expr', source }] }
          : child,
      ),
    )
  }

  // ── 拖动 / 缩放 ────────────────────────────────────────────────
  function beginDrag(
    event: ReactPointerEvent,
    child: StackChild,
    mode: 'move' | 'resize',
    corner?: Corner,
  ) {
    event.preventDefault()
    event.stopPropagation()
    pushHistory()
    setSelectedId(child.id)
    dragRef.current = {
      mode,
      id: child.id,
      corner,
      startX: event.clientX,
      startY: event.clientY,
      box: { ...child.box },
    }
    setDragging(true)
  }

  useEffect(() => {
    if (!dragging) return

    const handleMove = (event: PointerEvent) => {
      const drag = dragRef.current
      const canvas = canvasRef.current
      if (drag === null || canvas === null) return

      const rect = canvas.getBoundingClientRect()
      const dx = ((event.clientX - drag.startX) / rect.width) * 100
      const dy = ((event.clientY - drag.startY) / rect.height) * 100
      // 像素网格 → 百分比步长（x 和 y 各自换算，这样格子才是正方形）
      const stepX = (GRID_PX / rect.width) * 100
      const stepY = (GRID_PX / rect.height) * 100
      const tolX = (SNAP_PX / rect.width) * 100
      const tolY = (SNAP_PX / rect.height) * 100
      const [otherXs, otherYs] = edgesOf(children, drag.id)
      const nextGuides: Guide[] = []
      const box = { ...drag.box }

      if (drag.mode === 'move') {
        const snappedX = snapAxis(clamp(box.x + dx, 0, 100 - box.w), otherXs, [0, 100 - box.w], stepX, tolX)
        const snappedY = snapAxis(clamp(box.y + dy, 0, 100 - box.h), otherYs, [0, 100 - box.h], stepY, tolY)
        box.x = snappedX.value
        box.y = snappedY.value
        if (snappedX.guide !== null) nextGuides.push({ axis: 'x', at: snappedX.guide })
        if (snappedY.guide !== null) nextGuides.push({ axis: 'y', at: snappedY.guide })
      } else {
        // 缩放：对角固定，只动被拖的那个角
        const corner = drag.corner ?? 'se'
        const west = corner === 'nw' || corner === 'sw'
        const north = corner === 'nw' || corner === 'ne'

        if (west) {
          const right = box.x + box.w
          const snapped = snapAxis(clamp(box.x + dx, 0, right - STACK_MIN_SIZE), otherXs, [0], stepX, tolX)
          box.x = snapped.value
          box.w = right - box.x
          if (snapped.guide !== null) nextGuides.push({ axis: 'x', at: snapped.guide })
        } else {
          const snapped = snapAxis(
            clamp(box.w + dx, STACK_MIN_SIZE, 100 - box.x),
            otherXs,
            [100, box.x + box.w],
            stepX,
            tolX,
          )
          box.w = snapped.value
          if (snapped.guide !== null) nextGuides.push({ axis: 'x', at: snapped.guide })
        }

        if (north) {
          const bottom = box.y + box.h
          const snapped = snapAxis(clamp(box.y + dy, 0, bottom - STACK_MIN_SIZE), otherYs, [0], stepY, tolY)
          box.y = snapped.value
          box.h = bottom - box.y
          if (snapped.guide !== null) nextGuides.push({ axis: 'y', at: snapped.guide })
        } else {
          const snapped = snapAxis(
            clamp(box.h + dy, STACK_MIN_SIZE, 100 - box.y),
            otherYs,
            [100, box.y + box.h],
            stepY,
            tolY,
          )
          box.h = snapped.value
          if (snapped.guide !== null) nextGuides.push({ axis: 'y', at: snapped.guide })
        }
      }

      setGuides(nextGuides)
      patchChild(drag.id, { box })
    }

    const handleUp = () => {
      dragRef.current = null
      setDragging(false)
      setGuides([])
    }

    window.addEventListener('pointermove', handleMove)
    window.addEventListener('pointerup', handleUp)
    return () => {
      window.removeEventListener('pointermove', handleMove)
      window.removeEventListener('pointerup', handleUp)
    }
  }, [dragging, children])

  // ── 图层操作 ──────────────────────────────────────────────────
  function moveLayer(id: string, delta: number) {
    pushHistory()
    setChildren((previous) => {
      const index = previous.findIndex((child) => child.id === id)
      const target = index + delta
      if (index < 0 || target < 0 || target >= previous.length) return previous
      const next = [...previous]
      const [item] = next.splice(index, 1)
      next.splice(target, 0, item)
      return next
    })
  }

  /**
   * 把 `fromId` 那块挪到 `toId` 那块的位置（图层列表里拖放用）。
   *
   * 注意 `children` 的**数组顺序就是 z 序**（后面的在上面），
   * 而图层列表是**倒序显示**的——所以这里统一按"数组下标"操作，
   * 显示的倒序交给渲染时 `.reverse()`，两边就不会打架。
   */
  function reorderLayer(fromId: string, toId: string) {
    if (fromId === toId) return
    const from = children.findIndex((child) => child.id === fromId)
    const to = children.findIndex((child) => child.id === toId)
    if (from < 0 || to < 0) return
    pushHistory()
    setChildren((previous) => {
      const next = [...previous]
      const [moved] = next.splice(from, 1)
      next.splice(to, 0, moved)
      return next
    })
  }

  function removeChild(id: string) {
    pushHistory()
    setChildren((previous) => previous.filter((child) => child.id !== id))
    if (selectedId === id) setSelectedId(null)
  }

  function addChild() {
    pushHistory()
    const used = new Set(children.map((child) => child.id))
    let index = children.length + 1
    while (used.has(`c${index}`)) index += 1
    const child = createStackChild(addKind as never, `c${index}`, { x: 8, y: 8, w: 84, h: 20 })
    setChildren((previous) => [...previous, child])
    setSelectedId(child.id)
  }

  /** 复制当前选中的块到"卡片内部剪贴板"。 */
  function copySelected() {
    if (selected === null) {
      setProblem('先选中一块再复制')
      return
    }
    setProblem(null)
    copyChild(selected)
  }

  /**
   * 粘一块进来。
   *
   * 两个细节：**换一个卡内唯一的 id**（同 id 会让 React key 撞、也会过不了校验），
   * **位置稍微错开 3%**（正好盖住原块的话，用户会以为没粘上）。
   */
  function pasteChild() {
    const source = readClipboard()
    if (source === null) {
      setProblem('剪贴板是空的：先选中一块按 Ctrl+C（或点下面的「复制」）')
      return
    }
    setProblem(null)
    pushHistory()

    const used = new Set(children.map((child) => child.id))
    let index = children.length + 1
    while (used.has(`c${index}`)) index += 1

    const box = {
      x: Math.min(Math.max(source.box.x + 3, 0), Math.max(0, 100 - source.box.w)),
      y: Math.min(Math.max(source.box.y + 3, 0), Math.max(0, 100 - source.box.h)),
      w: source.box.w,
      h: source.box.h,
    }
    const pasted: StackChild = { ...source, id: `c${index}`, box }
    setChildren((previous) => [...previous, pasted])
    setSelectedId(pasted.id)
  }

  function save() {
    const parsed = parseStackChildren(children)
    if (!parsed.ok) {
      setProblem('还有一块的位置不合法，先拖一下或改数值')
      return
    }
    onSave({
      ...definition,
      props: { children: parsed.children },
      // 全是默认值就把 style 去掉，定义保持干净
      ...(Object.keys(cardStyle).length > 0 ? { style: cardStyle } : { style: undefined }),
    })
    onClose()
  }

  return (
    <dialog
      className="editor stacked"
      aria-label="复合卡片编辑器"
      ref={(node) => {
        dialogRef.current = node
        if (node !== null && !node.open) node.showModal()
      }}
    >
      <div className="stacked__body">
        {/* 左：属性 */}
        <section className="stacked__panel" aria-label="属性">
          <p className="stacked__title">整张卡</p>
          {/* 卡片级外观：整张卡的背景与透明度（和块级是两个层级） */}
          <Field label="卡片背景">
            <Select
              value={cardStyle.background ?? 'none'}
              options={[
                ['none', '透明（跟格子一样）'],
                ['paper', '纸色'],
                ['sunken', '凹色（略深）'],
                ['accent-soft', '淡蓝'],
              ]}
              onChange={(value) =>
                setCardStyle((previous) => {
                  const next = { ...previous }
                  if (value === 'none') delete next.background
                  else next.background = value
                  return next
                })
              }
            />
          </Field>
          <Field label="卡片透明度（含内容）">
            <Select
              value={cardStyle.opacity ?? '1'}
              options={[
                ['1', '不透明'],
                ['0.85', '90%'],
                ['0.6', '60%'],
                ['0.35', '35%'],
              ]}
              onChange={(value) =>
                setCardStyle((previous) => {
                  const next = { ...previous }
                  if (value === '1') delete next.opacity
                  else next.opacity = value
                  return next
                })
              }
            />
          </Field>

          <p className="stacked__title">选中的块</p>
          {selected === null ? (
            <p className="editor__hint">先在画布或图层里选中一块。</p>
          ) : (
            <Properties
              child={selected}
              onChange={(patch) => patchChild(selected.id, patch)}
              onProp={(key, value) => setChildProps(selected.id, key, value)}
              onExpression={(source) => setChildExpression(selected.id, source)}
              onStyle={(key, value) =>
                patchChild(selected.id, {
                  style: (() => {
                    const next: Record<string, string> = { ...(selected.style ?? {}) }
                    if (value === '' || value === 'none' || value === '1') delete next[key]
                    else next[key] = value
                    return Object.keys(next).length === 0 ? undefined : next
                  })(),
                })
              }
            />
          )}
        </section>

        {/* 中：画布 */}
        <section className="stacked__canvasWrap" aria-label="画布">
          <div
            className="stacked__canvas"
            ref={canvasRef}
            onPointerDown={() => setSelectedId(null)}
          >
            {children.map((child) => {
              const spec = CATALOG[child.kind]
              if (spec === undefined) return null
              const Renderer = spec.render
              const box = child.box
              return (
                <div
                  key={child.id}
                  className="stacked__cell"
                  data-selected={child.id === selectedId ? '' : undefined}
                  style={{
                    left: `${box.x}%`,
                    top: `${box.y}%`,
                    width: `${box.w}%`,
                    height: `${box.h}%`,
                    // 块级背景/透明度：编辑时就要看到最终效果（和 StackCard 用同一个函数）
                    ...(backgroundVar(child.style?.background) === null
                      ? {}
                      : { background: backgroundVar(child.style?.background) as string }),
                    ...(child.style?.opacity === undefined
                      ? {}
                      : { opacity: Number(child.style.opacity) }),
                  }}
                  onPointerDown={(event) => beginDrag(event, child, 'move')}
                >
                  <Renderer
                    definition={{
                      id: `${definition.id}/${child.id}`,
                      type: child.kind,
                      props: child.props,
                      data: child.data,
                      version: 1,
                    }}
                    values={values[child.id] ?? []}
                  />
                  {/* 选择罩：块里的内容可能是 iframe、按钮、可滚动的列表——
                      它们会把 pointerdown 吃掉，导致"这一块点不中、拖不动"（作者报的）。
                      盖一层透明罩，鼠标事件就总是落在我们的盒子上。 */}
                  <span className="stacked__shield" aria-hidden="true" />
                  {child.id === selectedId &&
                    CORNERS.map((corner) => (
                      <span
                        key={corner}
                        className={`stacked__handle stacked__handle--${corner}`}
                        onPointerDown={(event) => beginDrag(event, child, 'resize', corner)}
                      />
                    ))}
                </div>
              )
            })}

            {/* 吸附参考线 */}
            {guides.map((guide) => (
              <span
                key={`${guide.axis}-${guide.at}`}
                className="stacked__guide"
                data-axis={guide.axis}
                style={guide.axis === 'x' ? { left: `${guide.at}%` } : { top: `${guide.at}%` }}
              />
            ))}
          </div>
          <p className="stacked__hint">
            拖块移动 · 拖角缩放 · 会吸附到 5% 网格与相邻块的边/中线
          </p>
        </section>

        {/* 右：图层 */}
        <section className="stacked__panel" aria-label="图层">
          <p className="stacked__title">图层（上面的在上层）</p>
          <div className="stacked__layers">
            {children
              .map((child, index) => ({ child, index }))
              .reverse()
              .map(({ child }) => (
                <div
                  key={child.id}
                  className="stacked__layer"
                  data-selected={child.id === selectedId ? '' : undefined}
                  data-dragging={child.id === draggingLayer ? '' : undefined}
                  draggable
                  onDragStart={() => setDraggingLayer(child.id)}
                  onDragEnd={() => setDraggingLayer(null)}
                  onDragOver={(event) => {
                    // 不 preventDefault 的话浏览器不会触发 drop
                    event.preventDefault()
                  }}
                  onDrop={(event) => {
                    event.preventDefault()
                    if (draggingLayer !== null) reorderLayer(draggingLayer, child.id)
                    setDraggingLayer(null)
                  }}
                  onClick={() => setSelectedId(child.id)}
                  title="拖到别的位置可以换层级"
                >
                  <span className="stacked__layerName">
                    {CATALOG[child.kind]?.title ?? child.kind}
                    {typeof child.props.text === 'string' && child.props.text !== ''
                      ? ` · ${String(child.props.text).slice(0, 8)}`
                      : ''}
                  </span>
                  <span className="stacked__layerActions">
                    <button type="button" title="上移" onClick={() => moveLayer(child.id, 1)}>
                      ↑
                    </button>
                    <button type="button" title="下移" onClick={() => moveLayer(child.id, -1)}>
                      ↓
                    </button>
                    <button type="button" title="删除这块" onClick={() => removeChild(child.id)}>
                      ✕
                    </button>
                  </span>
                </div>
              ))}
            {children.length === 0 && <p className="editor__hint">还没有内容。</p>}
          </div>

          <div className="stacked__add">
            <select
              className="editor__input"
              value={addKind}
              onChange={(event) => setAddKind(event.target.value as CardType)}
            >
              {STACK_LEAF_KINDS.map((kind) => (
                <option key={kind} value={kind}>
                  {CATALOG[kind]?.title ?? kind}
                </option>
              ))}
            </select>
            <button className="editor__button" type="button" onClick={addChild}>
              ＋ 加一块
            </button>
          </div>
          <span className="editor__hint">
            可用的种类来自目录（只能放 {STACKABLE_TYPES.length} 种"能当子块"的类型）。
          </span>
        </section>
      </div>

      {problem !== null && <p className="editor__problem">{problem}</p>}

      <div className="editor__actions">
        <button
          className="editor__button"
          type="button"
          disabled={history.length === 0}
          title="撤销（Ctrl+Z）"
          onClick={undo}
        >
          ↶ 撤销
        </button>
        <button
          className="editor__button"
          type="button"
          disabled={future.length === 0}
          title="重做（Ctrl+Shift+Z）"
          onClick={redo}
        >
          ↷ 重做
        </button>
        <button
          className="editor__button"
          type="button"
          disabled={selected === null}
          title="复制选中的块（Ctrl+C）"
          onClick={copySelected}
        >
          ⧉ 复制
        </button>
        <button
          className="editor__button"
          type="button"
          title="粘贴一块（Ctrl+V）"
          onClick={pasteChild}
        >
          ⧉ 粘贴
        </button>
        <button className="editor__button editor__button--primary" type="button" onClick={save}>
          保存这 {children.length} 块
        </button>
        <button className="editor__button" type="button" onClick={onClose}>
          取消
        </button>
      </div>
    </dialog>
  )
}

/** 属性面板：按子块类型给不同的旋钮。 */
function Properties({
  child,
  onChange,
  onProp,
  onExpression,
  onStyle,
}: {
  child: StackChild
  onChange: (patch: Partial<StackChild>) => void
  onProp: (key: string, value: unknown) => void
  onExpression: (source: string) => void
  /** 块级外观（这一块所占区域的背景/透明度） */
  onStyle: (key: 'background' | 'opacity', value: string) => void
}) {
  const box = child.box
  const expression = child.data[0]?.kind === 'expr' ? child.data[0].source : ''
  const unit = typeof child.props.unit === 'string' ? child.props.unit : ''

  return (
    <div className="stacked__props">
      <Field label="位置 · 左 / 上（%）">
        <NumberInput value={box.x} onChange={(value) => onChange({ box: { ...box, x: value } })} />
        <NumberInput value={box.y} onChange={(value) => onChange({ box: { ...box, y: value } })} />
      </Field>
      <Field label="大小 · 宽 / 高（%）">
        <NumberInput
          value={box.w}
          min={STACK_MIN_SIZE}
          onChange={(value) => onChange({ box: { ...box, w: value } })}
        />
        <NumberInput
          value={box.h}
          min={STACK_MIN_SIZE}
          onChange={(value) => onChange({ box: { ...box, h: value } })}
        />
      </Field>

      {/* 块级外观：这一块**所占区域**的背景与透明度（和"整张卡"是两个层级） */}
      <Field label="这一块的背景">
        <Select
          value={child.style?.background ?? 'none'}
          options={[
            ['none', '透明（透出卡片）'],
            ['paper', '纸色'],
            ['sunken', '凹色（略深）'],
            ['accent-soft', '淡蓝'],
          ]}
          onChange={(value) => onStyle('background', value)}
        />
      </Field>
      <Field label="这一块的透明度">
        <Select
          value={child.style?.opacity ?? '1'}
          options={[
            ['1', '不透明'],
            ['0.85', '90%'],
            ['0.6', '60%'],
            ['0.35', '35%'],
          ]}
          onChange={(value) => onStyle('opacity', value)}
        />
      </Field>

      {child.kind === 'text' && (
        <>
          <Field label="内容">
            <textarea
              className="editor__input editor__input--long"
              value={typeof child.props.text === 'string' ? child.props.text : ''}
              onChange={(event) => onProp('text', event.target.value)}
            />
          </Field>
          <Field label="字号">
            <Select
              value={typeof child.props.size === 'string' ? child.props.size : 'sm'}
              options={[
                ['sm', '小'],
                ['md', '中'],
                ['lg', '大'],
                ['xl', '特大'],
              ]}
              onChange={(value) => onProp('size', value)}
            />
          </Field>
          <Field label="字体">
            <Select
              value={typeof child.props.font === 'string' ? child.props.font : 'body'}
              options={[
                ['body', '正文体'],
                ['display', '标题体'],
                ['data', '等宽体'],
              ]}
              onChange={(value) => onProp('font', value)}
            />
          </Field>
          <Field label="颜色">
            <Select
              value={typeof child.props.tone === 'string' ? child.props.tone : 'ink'}
              options={[
                ['ink', '墨'],
                ['soft', '淡墨'],
                ['accent', '蓝'],
                ['ok', '绿'],
                ['alert', '红'],
              ]}
              onChange={(value) => onProp('tone', value)}
            />
          </Field>
          <Field label="粗体 / 斜体">
            <Select
              value={typeof child.props.weight === 'string' ? child.props.weight : 'normal'}
              options={[
                ['normal', '常规'],
                ['600', '半粗'],
                ['700', '粗'],
              ]}
              onChange={(value) => onProp('weight', value)}
            />
            <button
              className="editor__button"
              type="button"
              data-active={child.props.italic === true ? '' : undefined}
              onClick={() => onProp('italic', child.props.italic !== true)}
            >
              斜体
            </button>
          </Field>
          <Field label="对齐">
            <Select
              value={typeof child.props.align === 'string' ? child.props.align : 'left'}
              options={[
                ['left', '左'],
                ['center', '中'],
                ['right', '右'],
              ]}
              onChange={(value) => onProp('align', value)}
            />
          </Field>
        </>
      )}

      {(child.kind === 'value' || child.kind === 'bar') && (
        <>
          <Field label="取数（表达式）">
            <textarea
              className="editor__input editor__input--long editor__input--code"
              placeholder="round(7 * 100 / 30)"
              value={expression}
              onChange={(event) => onExpression(event.target.value)}
            />
          </Field>
          {/* 实时预览：改表达式的同时就知道算出来是多少——不用保存再回格子看 */}
          {expression.trim() !== '' && (
            <ExpressionPreview source={expression} />
          )}
          {child.kind === 'value' && (
            <>
              <Field label="单位">
                <input
                  className="editor__input"
                  value={unit}
                  onChange={(event) => onProp('unit', event.target.value)}
                />
              </Field>
              <Field label="小数位">
                <NumberInput
                  value={typeof child.props.digits === 'number' ? child.props.digits : 0}
                  onChange={(value) => onProp('digits', value)}
                />
              </Field>
              <Field label="字号">
                <Select
                  value={typeof child.props.size === 'string' ? child.props.size : 'md'}
                  options={[
                    ['sm', '小'],
                    ['md', '中'],
                    ['lg', '大'],
                    ['xl', '特大'],
                  ]}
                  onChange={(value) => onProp('size', value)}
                />
              </Field>
            </>
          )}
          {child.kind === 'bar' && (
            <>
              <Field label="满格是多少">
                <NumberInput
                  value={typeof child.props.max === 'number' ? child.props.max : 100}
                  onChange={(value) => onProp('max', value)}
                />
              </Field>
              <Field label="粗细">
                <NumberInput
                  value={typeof child.props.thickness === 'number' ? child.props.thickness : 6}
                  onChange={(value) => onProp('thickness', value)}
                />
              </Field>
              <Field label="数值位置">
                <Select
                  value={
                    typeof child.props.showValue === 'string' ? child.props.showValue : 'right'
                  }
                  options={[
                    ['right', '右边'],
                    ['inside', '条内'],
                    ['none', '不显示'],
                  ]}
                  onChange={(value) => onProp('showValue', value)}
                />
              </Field>
            </>
          )}
          <Field label="颜色">
            <Select
              value={typeof child.props.tone === 'string' ? child.props.tone : 'accent'}
              options={[
                ['accent', '蓝'],
                ['ok', '绿'],
                ['alert', '红'],
                ['ink', '墨'],
                ['soft', '淡墨'],
              ]}
              onChange={(value) => onProp('tone', value)}
            />
          </Field>
        </>
      )}

      {child.kind === 'sandbox' && (
        <>
          <Field label="HTML">
            <textarea
              className="editor__input editor__input--long editor__input--code"
              value={typeof child.props.html === 'string' ? child.props.html : ''}
              onChange={(event) => onProp('html', event.target.value)}
            />
          </Field>
          <Field label="CSS">
            <textarea
              className="editor__input editor__input--long editor__input--code"
              value={typeof child.props.css === 'string' ? child.props.css : ''}
              onChange={(event) => onProp('css', event.target.value)}
            />
          </Field>
        </>
      )}

      {!['text', 'value', 'bar', 'sandbox'].includes(child.kind) && (
        <p className="editor__hint">
          这块是"{CATALOG[child.kind]?.title ?? child.kind}"整卡复用：参数请用整卡的编辑器改，
          这里先只能调**位置和大小**。
        </p>
      )}
    </div>
  )
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="stacked__field">
      <span className="editor__label">{label}</span>
      <div className="stacked__fieldRow">{children}</div>
    </div>
  )
}

function NumberInput({
  value,
  min,
  onChange,
}: {
  value: number
  min?: number
  onChange: (value: number) => void
}) {
  return (
    <input
      className="editor__input stacked__number"
      type="number"
      value={Math.round(value * 10) / 10}
      onChange={(event) => {
        const next = Number(event.target.value)
        if (Number.isNaN(next)) return
        onChange(clamp(next, min ?? 0, 100))
      }}
    />
  )
}

function Select({
  value,
  options,
  onChange,
}: {
  value: string
  options: [string, string][]
  onChange: (value: string) => void
}) {
  return (
    <select
      className="editor__input"
      value={value}
      onChange={(event) => onChange(event.target.value)}
    >
      {options.map(([optionValue, label]) => (
        <option key={optionValue} value={optionValue}>
          {label}
        </option>
      ))}
    </select>
  )
}
/** 表达式实时预览：立刻告诉"算出来是多少 / 哪里写错了"。 */
function ExpressionPreview({ source }: { source: string }) {
  const result = evaluateExpression(source)
  return (
    <p className="stacked__preview" data-ok={result.ok ? '' : undefined}>
      {result.ok ? `现在算出来：${String(result.value)}` : `表达式有问题：${result.message}`}
    </p>
  )
}