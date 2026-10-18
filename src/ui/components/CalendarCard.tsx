import { useEffect, useState } from 'react'
import type { CalendarProps, QueryRange } from '../../core/component'
import { isoDayOf, monthGrid, monthRange, monthTitle, shiftMonth } from '../../core/calendar'
import { formatCell } from '../../data/bindings'
import { rowsAt } from './types'
import type { CardRenderProps } from './types'

const WEEKDAYS = ['一', '二', '三', '四', '五', '六', '日']

/**
 * 日历（规格 §5.3）—— **月视图**。
 *
 * 数据来自 `query` ＋ **时间窗口**：卡片告诉外壳"我要看这个月"，
 * 外壳把窗口叠到取数上（`QueryRange`），库里只返回落在窗口里的行。
 * 所以翻月不是前端筛数据，而是**换一次查询**——和"过滤/排序在库里做"是同一条纪律。
 *
 * 视图状态（当前是哪个月）只活在这个格子里：翻到别的月份不会改定义、也不落库。
 * 日/周/三日/年视图还没做（旧项目的算法结论在 `docs/legacy`，可移植）。
 */
export function CalendarCard({ definition, values, onWindow }: CardRenderProps) {
  const props = definition.props as CalendarProps
  const data = rowsAt(values)
  const binding = definition.data[0]
  const rangeColumn = binding?.kind === 'query' ? binding.rangeColumn : undefined

  const now = new Date()
  const [view, setView] = useState({ year: now.getFullYear(), month0: now.getMonth() })

  // 月份变了 → 把新的时间窗口交给外壳（它会重新取数）
  useEffect(() => {
    if (onWindow === undefined || rangeColumn === undefined) return
    const { fromUs, toUs } = monthRange(view.year, view.month0)
    const range: QueryRange = { column: rangeColumn, fromUs, toUs }
    onWindow(range)
  }, [onWindow, rangeColumn, view.year, view.month0])

  if (data === null) {
    return (
      <article className="card">
        <p className="card__label">{props.label || definition.title || '日历'}</p>
        <p className="card__note">这个日历没有拿到数据行（取数方式应该选「一份查询」）。</p>
      </article>
    )
  }

  // 把行按"本地日"分桶（行里的时间列就是我们开窗的那一列）
  const byDay = new Map<string, { title: string; done: boolean }[]>()
  if (rangeColumn !== undefined) {
    for (const row of data.rows) {
      const stamp = row[rangeColumn]
      if (typeof stamp !== 'number') continue
      const iso = isoDayOf(stamp)
      const list = byDay.get(iso) ?? []
      list.push({ title: formatCell(row.title, 'title'), done: row.completed_at_us !== null })
      byDay.set(iso, list)
    }
  }

  const grid = monthGrid(view.year, view.month0)
  const maxPerDay = props.maxPerDay !== undefined && props.maxPerDay > 0 ? props.maxPerDay : 2

  return (
    <article className="card">
      <div className="calendar__bar">
        <p className="card__label">{props.label || definition.title || '日历'}</p>
        <div className="calendar__nav">
          <button
            className="calendar__button"
            type="button"
            aria-label="上个月"
            onClick={() => setView((current) => shiftMonth(current.year, current.month0, -1))}
          >
            ‹
          </button>
          <span className="calendar__title">{monthTitle(view.year, view.month0)}</span>
          <button
            className="calendar__button"
            type="button"
            aria-label="下个月"
            onClick={() => setView((current) => shiftMonth(current.year, current.month0, 1))}
          >
            ›
          </button>
          <button
            className="calendar__button calendar__button--text"
            type="button"
            onClick={() => setView({ year: now.getFullYear(), month0: now.getMonth() })}
          >
            本月
          </button>
        </div>
      </div>

      <div className="calendar__weekdays" aria-hidden="true">
        {WEEKDAYS.map((weekday) => (
          <span key={weekday} className="calendar__weekday">
            {weekday}
          </span>
        ))}
      </div>

      <div className="calendar__grid">
        {grid.map((day) => {
          const items = byDay.get(day.iso) ?? []
          return (
            <div
              key={day.iso}
              className="calendar__cell"
              data-outside={day.inMonth ? undefined : ''}
              data-today={day.isToday ? '' : undefined}
            >
              <span className="calendar__day">{day.dayOfMonth}</span>
              {items.slice(0, maxPerDay).map((item, index) => (
                <span
                  key={`${day.iso}-${index}`}
                  className="calendar__item"
                  data-done={item.done ? '' : undefined}
                  title={item.title}
                >
                  {item.title}
                </span>
              ))}
              {items.length > maxPerDay && (
                <span className="calendar__more">还有 {items.length - maxPerDay} 条</span>
              )}
            </div>
          )
        })}
      </div>

      <p className="card__source">
        来源：{data.source}（{data.rows.length} 行）
      </p>
    </article>
  )
}
