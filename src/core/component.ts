/**
 * 组件契约与取数声明（规格 §5.2，第 5 步）。
 *
 * 纯 TypeScript：不 import React / Tauri / SQLite。
 *
 * 一条纪律（规格 §5.2）：**组件只能通过 `data` 声明取数，不许自己查库**。
 * 组件把"我要什么数"写进定义里，由 `src/data` 去取、把结果递给它——
 * 只有这样，将来才做得了缓存、离线与同步。
 */

import { parseLocalDate } from './dates'

/** 组件能活在哪种"信封"里（D-106）。现在是 panel；将来条模式只是多一个值。 */
export type Envelope = 'panel' | 'bar'

/** 目录里的组件类型。M1′ 收尾：规格 §5.3 的 8 个都齐了。 */
/**
 * 组件类型＝「占位面板」＋「卡片类型」。
 * 卡片类型清单在 `core/catalog.ts`（唯一来源），这里只做并集。
 */
export type ComponentType = 'pane' | CardType

/**
 * 所有组件类型的**运行时清单**（校验定义时用）。
 * 同样从 `catalog.ts` 派生：这里不再手写第二份清单。
 */
export const ALL_COMPONENT_TYPES: readonly ComponentType[] = ['pane', ...CARD_TYPES]

import { CARD_TYPES } from './catalog'
import type { CardType } from './catalog'
import { parseStackChildren } from './stack'
import type { StackProps } from './stack'

/** 可以被"数一数"、被查询的本地表（Rust 侧有同名白名单，两边必须一致）。 */
export type CountableTable = 'area' | 'task' | 'event' | 'component'

export const BINDING_KINDS = ['static', 'count', 'days-until', 'expr', 'query'] as const

/** 一条"数多少行"的声明（`count` 与 `ratio` 的两端共用）。 */
export type CountDeclaration = {
  table: CountableTable
  /** 命名过滤；不填＝all */
  filter?: string
}

/** 每种表支持的**命名过滤**（必须与 Rust 侧 `RowFilter::parse` 完全一致）。 */
export const TABLE_FILTERS: Record<CountableTable, readonly string[]> = {
  task: ['all', 'open', 'done'],
  event: ['all', 'upcoming', 'past'],
  area: ['all'],
  component: ['all'],
}

export function isAllowedFilter(table: CountableTable, filter: string): boolean {
  return TABLE_FILTERS[table].includes(filter)
}

/**
 * 取数声明。前四种**算出"一个数"**，最后一种**查出"若干行"**：
 * - `static`     静态值
 * - `count`      本地表里没被软删除的行数
 * - `days-until` 距离某个日期还有几天（写死的快捷方式）
 * - `expr`       **自写表达式**（第 6 步）：白名单函数 ＋ 自己的 parser/evaluator，永不 eval
 * - `query`      **一份查询**（M1′）：表 ＋ 列 ＋ 命名过滤 ＋ 排序 ＋ 条数 → 若干行
 *
 * 注意 `query` 里所有涉及**名字**的东西（表、列、过滤名、排序列）都由 Rust 侧白名单把关；
 * 这边只校验"形状对不对"——两边的职责不要混。
 */
export type DataBinding =
  | { kind: 'static'; value: number; unit?: string }
  | {
      kind: 'count'
      table: CountableTable
      /** 命名过滤（task 的 open/done、event 的 upcoming/past）；不填＝all */
      filter?: string
    }
  | {
      kind: 'ratio'
      /**
       * 分子/分母各是一条"数行数"的声明。
       *
       * 为什么需要这个种类：`count` 只能给出**一个**数，而"未完成占全部的百分比"
       * 需要两个数相除——之前只能写死一个数字，或者让进度条用一个不相干的分母。
       * 这里让两条声明都留在数据里，渲染层才有得算（也才对 AI 友好）。
       */
      numerator: CountDeclaration
      denominator: CountDeclaration
      /** 是否乘 100（默认 true：这类需求几乎都是百分比） */
      percent?: boolean
    }
  | {
      kind: 'sum'
      table: CountableTable
      /** 要求和的那一列（必须是这张表的数值列；Rust 侧会再校验一遍） */
      column: string
      /** 命名过滤；不填＝all */
      filter?: string
    }
  | { kind: 'days-until'; date: string }
  | { kind: 'expr'; source: string; unit?: string }
  | {
      kind: 'query'
      table: CountableTable
      /** 只取这些列；不填＝用 Rust 里那套默认列 */
      columns?: string[]
      /** 命名过滤（如 task 的 open / done）；不填＝all */
      filter?: string
      /** 按哪列排；null / 不填＝不排序 */
      orderBy?: string | null
      descending?: boolean
      /** 最多几行（1–500，Rust 侧还会再夹一次） */
      limit?: number
      /**
       * **按哪个时间列开窗**（日历用）。声明的是"窗口要看哪一列"，
       * 真正的窗口（哪个月）是**视图状态**，由格子渲染器在取数时叠上来（见 `QueryRange`）。
       */
      rangeColumn?: string
      /** 一次性的窗口（**不落库**）：由 `withQueryRange` 在取数前叠上去 */
      range?: QueryRange
    }

/** 一次查询的上限（前端先挡一层，Rust 侧还会再夹）。 */
export const QUERY_MAX_LIMIT = 500
export const QUERY_MAX_COLUMNS = 12

/** 表达式长度上限：只是防呆（真正的安全来自"表达式不是程序"，见 core/expr）。 */
export const EXPR_MAX_LENGTH = 500

/** 组件定义 —— 它是一份**数据**，不是代码。 */
export type ComponentDefinition<P = unknown> = {
  id: string
  type: ComponentType
  title?: string
  props: P
  data: DataBinding[]
  style?: Record<string, string>
  version: number
}

/** 定义格式版本。读不懂就跳过这个组件（不是让应用打不开）。 */
export const DEFINITION_VERSION = 1

/** 指标卡的参数。 */
export type MetricProps = {
  /** 这个数字是什么（显示在数字上方） */
  label: string
}

/** 进度条的参数：一个百分比（值来自 data）。 */
export type ProgressProps = {
  label: string
  /** 分母，通常是 100 */
  max: number
}

/** 倒计时的参数：目标日期另写在 data 声明里，`target` 只是拿来显示。 */
export type CountdownProps = {
  label: string
  /** 目标日期（'YYYY-MM-DD'），可空——表达式算出来的倒计时就没有这个 */
  target?: string
}

/** 文本组件的参数：它不需要取数（data 为空）。 */
export type TextProps = {
  text: string
}

/** 列表组件的参数：哪列当主文字、哪列当副信息。 */
export type ListProps = {
  label: string
  /** 主文字取哪一列（空 = 用第一列） */
  titleColumn?: string
  /** 副文字取哪一列（如 due_at_us，会格式化成日期；空 = 不显示） */
  metaColumn?: string
  /** 没有数据时说什么 */
  emptyText?: string
}

/** 表格组件的参数。它把查询回来的每一列都摆出来。 */
export type TableProps = {
  label: string
  emptyText?: string
}

/** 日历组件的参数（月视图）。数据是"落在当前月的行"。 */
export type CalendarProps = {
  label: string
  /** 每天最多显示几条（多了就只显示"还有 N 条"） */
  maxPerDay?: number
}

/**
 * 按钮能触发的**动作**（规格 §5.3：跳转、触发一个动作）。
 *
 * 注意这里**没有"直接写数据"的动作**：凡是写，都要经过用户确认或填写
 * （`new-task` 打开的是录入对话框，不是"静默插一条"）。
 * 动作本身是**数据**（存在定义里），所以将来 AI 也能生成按钮，而不会因此获得执行任意代码的能力。
 */
export type ButtonAction =
  | { kind: 'new-task' }
  | { kind: 'refresh' }

export const BUTTON_ACTIONS: ButtonAction['kind'][] = ['new-task', 'refresh']

/** 按钮组件的参数。 */
/**
 * 沙箱组件的 props（M4′）。
 *
 * `html` 是**正文**，`css` 是附加样式。两者都被塞进一个 `sandbox="allow-scripts"` 的 iframe，
 * **不给 `allow-same-origin`** —— 于是它落在一个"不透明源"里：读不到主文档、拿不到 cookie、
 * 也碰不到 localStorage（这条有测试证据，见 spec §5）。
 */
/**
 * **卡片外观**（存进 `definition.style`）。
 *
 * 为什么只有三个旋钮：卡片的排版是它自己的事（每种卡的布局都不同），
 * 但"整体大小 / 对齐 / 字体"是**跨类型通用**的诉求。
 * `zoom` 是 Chromium 支持的整块缩放——它连卡片内部写死的字号一起放大，
 * 所以加一个"大小"旋钮就能真的管用，而不必要求每种卡都把字号写成变量。
 */
export const CARD_ZOOMS = ['0.85', '1', '1.15', '1.3'] as const
export const CARD_ALIGNS = ['left', 'center', 'right'] as const
export const CARD_FONTS = ['body', 'display', 'data'] as const

/** 卡片背景（用语义名而不是十六进制：这样明暗主题自动跟随）。 */
export const CARD_BACKGROUNDS = ['none', 'paper', 'sunken', 'accent-soft'] as const
/** 整张卡的不透明度档（含内容）。 */
export const CARD_OPACITIES = ['1', '0.85', '0.6', '0.35'] as const

export const CARD_APPEARANCE_LABELS = {
  zoom: { '0.85': '小', '1': '标准', '1.15': '大', '1.3': '特大' } as Record<string, string>,
  align: { left: '左对齐', center: '居中', right: '右对齐' } as Record<string, string>,
  font: { body: '正文体', display: '标题体', data: '等宽体' } as Record<string, string>,
  background: {
    none: '透明（跟格子一样）',
    paper: '纸色',
    sunken: '凹色（略深）',
    'accent-soft': '淡蓝',
  } as Record<string, string>,
  opacity: { '1': '不透明', '0.85': '90%', '0.6': '60%', '0.35': '35%' } as Record<string, string>,
}

/**
 * 背景语义名 → 令牌变量。
 *
 * 为什么存**语义名**（paper/sunken/accent-soft）而不是 `#FAFAF9` 这样的值：
 * 令牌是明暗两套的，存死颜色在切主题时会变成"一块不合群的白板"。
 */
export const CARD_BACKGROUND_VARS: Record<string, string> = {
  paper: 'var(--gb-paper)',
  sunken: 'var(--gb-paper-sunken)',
  'accent-soft': 'var(--gb-accent-soft)',
}

/**
 * 语义背景名 → 令牌变量；
one/未知 → null（表示不画背景）。
 * 卡片级与块级共用这一个函数，免得两处映射写歪一个。
 */
export function backgroundVar(name: string | undefined): string | null {
  if (name === undefined || name === 'none') return null
  return CARD_BACKGROUND_VARS[name] ?? null
}

/** 原子件：只显示一个数字（没有标签、没有来源行）。 */
export type ValueProps = {
  unit?: string
  /** 小数位（0–4） */
  digits?: number
  /** 字号档：sm / md / lg / xl */
  size?: string
  /** 颜色语义：ink / soft / accent / ok / alert */
  tone?: string
  align?: 'left' | 'center' | 'right'
}

/** 图表件：圆环进度。 */
export type RingProps = {
  max?: number
  /** 环的粗细（2–20） */
  thickness?: number
  tone?: string
  /** 百分比数字画在环心里？ */
  showValue?: 'none' | 'center'
  unit?: string
}

/** 图表件：饼图（把行按某列聚成几块）。 */
export type PieProps = {
  /** 按哪一列分类（默认 priority） */
  groupColumn?: string
  showLegend?: boolean
}

/** 原子件：只画一条进度条。 */
export type BarProps = {
  max?: number
  tone?: string
  /** 条的粗细（px，2–24） */
  thickness?: number
  /** 数值显示在哪：不显示 / 右边 / 条内 */
  showValue?: 'none' | 'right' | 'inside'
}

export type SandboxProps = {
  /**
   * 这张卡允许读哪张表的哪些列（可省）。
   * 省略＝不限制（本机单用户、沙箱无网络，真正的越权风险是"把数据传出去"）。
   */
  scopes?: unknown[]
  html: string
  css?: string
}

export type ButtonProps = {
  label: string
  action: ButtonAction
}

/** 动作的中文说法（编辑器下拉与卡片提示共用）。 */
export const BUTTON_ACTION_LABELS: Record<ButtonAction['kind'], string> = {
  'new-task': '加一条待办（会打开录入框）',
  refresh: '让所有卡片重读一次数据',
}

/**
 * 命名过滤的中文说法（编辑器下拉、变更卡片、来源行共用）。
 *
 * 选项**本身**来自 Rust 的 `table_schema`（白名单），这里只是给人看的名字。
 */
export const FILTER_LABELS: Record<string, string> = {
  all: '全部（没被删的）',
  open: '还没完成的',
  done: '已完成的',
  upcoming: '还没结束的日程',
  past: '已经过去的日程',
}

/**
 * **视图里的临时排序**（不进数据库）。
 *
 * 为什么要有这个东西：规格 §5.3 说表格要"可排序"，但"我现在想按这列看看"
 * 是**临时的看法**而不是组件的定义。把两者分开之后：
 *   - 定义（持久）：默认按什么排 —— 在编辑器里改，落库；
 *   - 视图状态（临时）：点表头换一个排法 —— 只活在当前格子里，关掉就没了。
 * 于是"点表头"不需要写库，也不会把别人的定义改掉。
 */
export type QuerySort = {
  column: string
  descending: boolean
}

/** 把临时排序叠加到一条取数声明上（纯函数，不改原对象；非 query 原样返回）。 */
export function withQuerySort(binding: DataBinding, sort: QuerySort | null | undefined): DataBinding {
  if (sort === null || sort === undefined) return binding
  if (binding.kind !== 'query') return binding
  return { ...binding, orderBy: sort.column, descending: sort.descending }
}

/**
 * **时间窗口**（左闭右开，微秒）：日历说"我要看这个月"，取数就只取落在窗口里的行。
 *
 * 它和 `QuerySort` 是同一类东西：**视图状态**，不写进定义、不落库。
 * 定义里只声明"按哪一列开窗"（`rangeColumn`），窗口本身随翻月变化。
 */
export type QueryRange = {
  column: string
  fromUs: number
  toUs: number
}

/** 把时间窗口叠加到一条取数声明上（纯函数；没声明 `rangeColumn` 的不受影响）。 */
export function withQueryRange(binding: DataBinding, range: QueryRange | null | undefined): DataBinding {
  if (range === null || range === undefined) return binding
  if (binding.kind !== 'query') return binding
  if (binding.rangeColumn !== range.column) return binding
  return { ...binding, range }
}

/** 工具栏上能新建的指标卡种类。 */
export type MetricPreset = 'countdown' | 'task-count' | 'expr-countdown'

/** 考研日：规格 §5.3 里那个例子的日期（将来由作者自己改，先写死成预设）。 */
export const EXAM_DATE = '2026-12-26'

/**
 * 首次启动"播种"的那张卡片。**面板 id 与定义 id 必须一致**——
 * 格子渲染器是拿面板 id 去共享状态里找自己的定义的（见 ui/components/ComponentPane.tsx）。
 */
export const SEED_METRIC_ID = 'metric-countdown'

/** 播种用的定义（出厂就带一张倒计时卡，工作区不该是空的）。 */
export function createSeedMetricDefinition(): ComponentDefinition<MetricProps> {
  return createMetricDefinition('countdown', SEED_METRIC_ID)
}

/**
 * 新建一个某类型的组件实例（目录里点「＋ 新建」时用）。
 *
 * 每一类给一套**能立刻看见东西**的出厂值：新卡片不该是空白或者报错。
 * 这也是"组件是数据"的体现——这里只造数据，不涉及任何界面代码。
 */
export function createDefaultDefinition(type: ComponentType, id: string): ComponentDefinition {
  switch (type) {
    case 'metric':
      return {
        id,
        type,
        title: '指标卡',
        props: { label: '距离考研' } satisfies MetricProps,
        data: [{ kind: 'expr', source: `days_between(now(), date('${EXAM_DATE}'))`, unit: '天' }],
        version: DEFINITION_VERSION,
      }

    case 'progress':
      return {
        id,
        type,
        title: '进度',
        props: { label: '本月已过', max: 100 } satisfies ProgressProps,
        data: [
          {
            kind: 'expr',
            source: 'round(days_between(month_start(now()), now()) / days_in_month(now()) * 100)',
            unit: '%',
          },
        ],
        version: DEFINITION_VERSION,
      }

    case 'countdown':
      return {
        id,
        type,
        title: '倒计时',
        props: { label: '距离考研', target: EXAM_DATE } satisfies CountdownProps,
        data: [{ kind: 'days-until', date: EXAM_DATE }],
        version: DEFINITION_VERSION,
      }

    case 'text':
      return {
        id,
        type,
        title: '文本',
        props: { text: '在这里写点什么：说明、链接、随手记。' } satisfies TextProps,
        data: [],
        version: DEFINITION_VERSION,
      }

    case 'list':
      return {
        id,
        type,
        title: '待办列表',
        props: {
          label: '待办',
          titleColumn: 'title',
          metaColumn: 'due_at_us',
          emptyText: '还没有待办。',
        } satisfies ListProps,
        // 一份查询：task 表里"没完成的"，按截止时间排，最多 20 行
        data: [
          {
            kind: 'query',
            table: 'task',
            filter: 'open',
            orderBy: 'due_at_us',
            limit: 20,
          },
        ],
        version: DEFINITION_VERSION,
      }

    case 'table':
      return {
        id,
        type,
        title: '明细表',
        props: { label: '全部任务', emptyText: '这里还没有数据。' } satisfies TableProps,
        // 表格看的是"明细"：不筛完成状态，默认按截止时间，最多 30 行
        data: [
          {
            kind: 'query',
            table: 'task',
            orderBy: 'due_at_us',
            limit: 30,
          },
        ],
        version: DEFINITION_VERSION,
      }

    case 'calendar':
      return {
        id,
        type,
        title: '日历',
        props: { label: '这个月', maxPerDay: 2 } satisfies CalendarProps,
        // 按 task.due_at_us 开窗：看"这个月有哪些事要交"
        data: [
          {
            kind: 'query',
            table: 'task',
            filter: 'open',
            orderBy: 'due_at_us',
            limit: 200,
            rangeColumn: 'due_at_us',
          },
        ],
        version: DEFINITION_VERSION,
      }

    case 'button':
      return {
        id,
        type,
        title: '按钮',
        props: { label: '加一条待办', action: { kind: 'new-task' } } satisfies ButtonProps,
        data: [],
        version: DEFINITION_VERSION,
      }

    case 'sandbox':
      return {
        id,
        type,
        title: '沙箱组件',
        props: {
          html: `<div class="wrap">
  <p class="big" id="total">—</p>
  <p class="hint">这段 HTML 跑在沙箱里，读不到你的库。</p>
</div>`,
          css: `.wrap { display: flex; flex-direction: column; gap: 0.5rem; }
.big { margin: 0; font-size: 2rem; font-weight: 600; }
.hint { margin: 0; opacity: 0.6; font-size: 0.75rem; }`,
        } satisfies SandboxProps,
        // 沙箱组件也可以取数：把"要展示的东西"声明成 data，外壳取好再推进沙箱
        data: [{ kind: 'count', table: 'task' }],
        version: DEFINITION_VERSION,
      }

    case 'value':
      return {
        id,
        type,
        title: '数字',
        props: { unit: '', digits: 0, size: 'md', tone: 'ink', align: 'left' } satisfies ValueProps,
        data: [{ kind: 'count', table: 'task' }],
        version: DEFINITION_VERSION,
      }

    case 'bar':
      return {
        id,
        type,
        title: '进度条',
        props: { max: 100, tone: 'accent', thickness: 6, showValue: 'right' } satisfies BarProps,
        data: [{ kind: 'count', table: 'task' }],
        version: DEFINITION_VERSION,
      }

    case 'ring':
      return {
        id,
        type,
        title: '圆环进度',
        props: { max: 100, thickness: 10, tone: 'accent', showValue: 'center', unit: '%' } satisfies RingProps,
        data: [{ kind: 'expr', source: 'round(7 * 100 / 30)' }],
        version: DEFINITION_VERSION,
      }

    case 'pie':
      return {
        id,
        type,
        title: '饼图',
        props: { groupColumn: 'priority', showLegend: true } satisfies PieProps,
        data: [{ kind: 'query', table: 'task', limit: 200 }],
        version: DEFINITION_VERSION,
      }

    case 'stack':
      return {
        id,
        type,
        title: '订阅用量',
        props: {
          children: [
            {
              id: 'c1',
              kind: 'text',
              box: { x: 0, y: 0, w: 100, h: 22 },
              props: { text: 'Netflix · 12 / 30 天' },
              data: [],
            },
            {
              id: 'c2',
              kind: 'progress',
              box: { x: 0, y: 26, w: 100, h: 22 },
              props: { label: '本月已用', max: 30 },
              data: [{ kind: 'count', table: 'task' }],
            },
            {
              id: 'c3',
              kind: 'metric',
              box: { x: 0, y: 54, w: 100, h: 42 },
              props: { label: '库里未完成的待办' },
              data: [{ kind: 'count', table: 'task' }],
            },
          ],
        } satisfies StackProps,
        // 复合卡片自己**不取数**：每一块各自声明（这是它的设计要点）
        data: [],
        version: DEFINITION_VERSION,
      }

    case 'pane':
      return {
        id,
        type,
        title: '占位面板',
        props: {},
        data: [],
        version: DEFINITION_VERSION,
      }
  }
}

/** 造一份指标卡定义（纯函数，可单测）。 */
export function createMetricDefinition(
  preset: MetricPreset,
  id: string,
): ComponentDefinition<MetricProps> {
  switch (preset) {
    case 'countdown':
      return {
        id,
        type: 'metric',
        title: '倒计时',
        props: { label: '距离考研' },
        data: [{ kind: 'days-until', date: EXAM_DATE }],
        version: DEFINITION_VERSION,
      }
    case 'task-count':
      return {
        id,
        type: 'metric',
        title: '任务数',
        props: { label: '待办任务' },
        data: [{ kind: 'count', table: 'task' }],
        version: DEFINITION_VERSION,
      }
    case 'expr-countdown':
      return {
        id,
        type: 'metric',
        title: '表达式',
        props: { label: '距离考研（表达式算的）' },
        // 这就是路线第 6 步要看到的那个表达式
        data: [{ kind: 'expr', source: `days_between(now(), date('${EXAM_DATE}'))`, unit: '天' }],
        version: DEFINITION_VERSION,
      }
  }
}

/** 读不懂定义的各种情况。 */
/**
 * 沙箱组件里 html/css 各自的**最大字符数**（M4′）。
 *
 * 为什么要有上限：定义是要**存库、要同步**的。一段 5 MB 的 HTML 会让每次同步都背着它跑，
 * 而沙箱组件本来只该画一小块东西。64 KiB 足够写一个像样的小组件。
 */
export const SANDBOX_MAX_CHARS = 64 * 1024

export type DefinitionFailure =
  | 'empty'
  | 'not-json'
  | 'not-object'
  | 'unknown-version'
  | 'bad-shape'
  | 'unknown-type'
  | 'unknown-binding'
  | 'too-big'

export const DEFINITION_FAILURE_TEXT: Record<DefinitionFailure, string> = {
  empty: '空的',
  'not-json': '不是合法 JSON',
  'not-object': '不是对象',
  'unknown-version': '格式版本不认识',
  'bad-shape': '结构不对',
  'unknown-type': '类型不在目录里',
  'unknown-binding': '取数声明不认识',
  'too-big': '太大了（沙箱组件的 html/css 各自不能超过 64 KiB）',
}

export type DefinitionParseResult =
  | { ok: true; definition: ComponentDefinition }
  | { ok: false; reason: DefinitionFailure }

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/

/** 日期既要**长得对**，也要**真的存在**（2026-02-31 长得对但不存在）。 */
function isRealIsoDate(value: unknown): value is string {
  return typeof value === 'string' && ISO_DATE.test(value) && parseLocalDate(value) !== null
}

function isCountableTable(value: unknown): value is CountableTable {
  return value === 'area' || value === 'task' || value === 'event' || value === 'component'
}

/**
 * 校验一条"数多少行"的声明（`count` 与 `ratio` 的两端共用）。
 * 返回 null 表示不合法。
 */
function parseCountDeclaration(value: unknown): CountDeclaration | null {
  if (typeof value !== 'object' || value === null) return null
  const candidate = value as Record<string, unknown>
  if (!isCountableTable(candidate.table)) return null
  // 过滤是"命名过滤"，不是任意 SQL：只认这几组（与 Rust 侧 RowFilter::parse 一一对应）
  const filter = typeof candidate.filter === 'string' ? candidate.filter : undefined
  if (filter !== undefined && !isAllowedFilter(candidate.table, filter)) return null
  return filter === undefined
    ? { table: candidate.table }
    : { table: candidate.table, filter }
}

function parseBinding(value: unknown): DataBinding | null {
  if (typeof value !== 'object' || value === null) return null
  const binding = value as Record<string, unknown>

  switch (binding.kind) {
    case 'static':
      return typeof binding.value === 'number'
        ? {
            kind: 'static',
            value: binding.value,
            ...(typeof binding.unit === 'string' ? { unit: binding.unit } : {}),
          }
        : null
    case 'count': {
      const declaration = parseCountDeclaration(binding)
      return declaration === null ? null : { kind: 'count', ...declaration }
    }
    case 'sum': {
      if (!isCountableTable(binding.table)) return null
      const column = binding.column
      // 这里只能做形状校验（列名对不对得看 Rust 的表结构）；非法字符一律挡掉
      if (typeof column !== 'string' || !/^[a-z_][a-z0-9_]{0,63}$/.test(column)) return null
      const filter = typeof binding.filter === 'string' ? binding.filter : undefined
      if (filter !== undefined && !isAllowedFilter(binding.table, filter)) return null
      return filter === undefined
        ? { kind: 'sum', table: binding.table, column }
        : { kind: 'sum', table: binding.table, column, filter }
    }
    case 'ratio': {
      const numerator = parseCountDeclaration(binding.numerator)
      const denominator = parseCountDeclaration(binding.denominator)
      // 两端都得合法；非法的一端会让整条声明作废（不要让半条声明进库）
      if (numerator === null || denominator === null) return null
      return {
        kind: 'ratio',
        numerator,
        denominator,
        ...(binding.percent === false ? { percent: false } : {}),
      }
    }
    case 'days-until':
      return isRealIsoDate(binding.date) ? { kind: 'days-until', date: binding.date } : null
    case 'expr': {
      const source = binding.source
      // 这里**只做外壳校验**（非空、长度），语法错误留到求值时再报——
      // 那样用户能在卡片上看到"第 N 个字符处：少了右括号"，而不是卡片整张消失。
      if (typeof source !== 'string' || source.trim() === '' || source.length > EXPR_MAX_LENGTH) {
        return null
      }
      return {
        kind: 'expr',
        source,
        ...(typeof binding.unit === 'string' ? { unit: binding.unit } : {}),
      }
    }
    case 'query': {
      if (!isCountableTable(binding.table)) return null

      // 列：只能是短的非空字符串，数量有上限（名字对不对由 Rust 白名单管）
      let columns: string[] | undefined
      if (binding.columns !== undefined) {
        if (!Array.isArray(binding.columns)) return null
        if (binding.columns.length > QUERY_MAX_COLUMNS) return null
        if (!binding.columns.every((column) => typeof column === 'string' && column.trim() !== '')) {
          return null
        }
        columns = binding.columns as string[]
      }

      if (binding.filter !== undefined && typeof binding.filter !== 'string') return null
      if (
        binding.orderBy !== undefined &&
        binding.orderBy !== null &&
        typeof binding.orderBy !== 'string'
      ) {
        return null
      }
      if (binding.descending !== undefined && typeof binding.descending !== 'boolean') return null

      // 开窗列：只校验"是个非空字符串"（列名对不对由 Rust 白名单管）。
      // 注意**不解析 `range`**：窗口是视图状态，不该被存进定义里；存了也在这里丢掉。
      let rangeColumn: string | undefined
      if (binding.rangeColumn !== undefined) {
        if (typeof binding.rangeColumn !== 'string' || binding.rangeColumn.trim() === '') return null
        rangeColumn = binding.rangeColumn
      }

      let limit: number | undefined
      if (binding.limit !== undefined) {
        if (typeof binding.limit !== 'number' || !Number.isInteger(binding.limit)) return null
        if (binding.limit < 1 || binding.limit > QUERY_MAX_LIMIT) return null
        limit = binding.limit
      }

      return {
        kind: 'query',
        table: binding.table,
        ...(columns !== undefined ? { columns } : {}),
        ...(typeof binding.filter === 'string' ? { filter: binding.filter } : {}),
        ...(typeof binding.orderBy === 'string' ? { orderBy: binding.orderBy } : {}),
        ...(binding.orderBy === null ? { orderBy: null } : {}),
        ...(binding.descending === true ? { descending: true } : {}),
        ...(limit !== undefined ? { limit } : {}),
        ...(rangeColumn !== undefined ? { rangeColumn } : {}),
      }
    }
    default:
      return null
  }
}

/**
 * 校验一份组件定义。和布局一样：**失败不抛异常**，返回原因让调用方跳过它。
 */
export function parseDefinition(
  raw: string | null | undefined,
  knownTypes: readonly string[],
): DefinitionParseResult {
  if (raw === null || raw === undefined || raw.trim() === '') {
    return { ok: false, reason: 'empty' }
  }

  let value: unknown
  try {
    value = JSON.parse(raw)
  } catch {
    return { ok: false, reason: 'not-json' }
  }

  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return { ok: false, reason: 'not-object' }
  }

  const candidate = value as Record<string, unknown>
  if (candidate.version !== DEFINITION_VERSION) {
    return { ok: false, reason: 'unknown-version' }
  }

  if (
    typeof candidate.id !== 'string' ||
    candidate.id === '' ||
    typeof candidate.type !== 'string' ||
    typeof candidate.props !== 'object' ||
    candidate.props === null ||
    !Array.isArray(candidate.data)
  ) {
    return { ok: false, reason: 'bad-shape' }
  }

  if (!knownTypes.includes(candidate.type)) {
    return { ok: false, reason: 'unknown-type' }
  }

  // 复合卡片：子块列表要过 core/stack 的校验（类型不认识、几何非法都拒）
  if (candidate.type === 'stack') {
    const parsed = parseStackChildren((candidate.props as { children?: unknown }).children)
    if (!parsed.ok) return { ok: false, reason: 'bad-shape' }
  }

  // 沙箱组件多两道检查：必须有 html、而且 html/css 都不能超上限
  // （别的类型不在这里校验 props：它们的字段是"可选装饰"，错了顶多显示不全；
  //  沙箱的 html 是**正文**，空的就是一张白卡，体积大了会拖累整个同步）
  if (candidate.type === 'sandbox') {
    const props = candidate.props as { html?: unknown; css?: unknown }
    if (typeof props.html !== 'string' || props.html.trim() === '') {
      return { ok: false, reason: 'bad-shape' }
    }
    if (props.html.length > SANDBOX_MAX_CHARS) return { ok: false, reason: 'too-big' }
    if (props.css !== undefined) {
      if (typeof props.css !== 'string') return { ok: false, reason: 'bad-shape' }
      if (props.css.length > SANDBOX_MAX_CHARS) return { ok: false, reason: 'too-big' }
    }
  }

  const data: DataBinding[] = []
  for (const raw of candidate.data) {
    const binding = parseBinding(raw)
    if (binding === null) return { ok: false, reason: 'unknown-binding' }
    data.push(binding)
  }

  return {
    ok: true,
    definition: {
      id: candidate.id,
      type: candidate.type as ComponentType,
      ...(typeof candidate.title === 'string' ? { title: candidate.title } : {}),
      props: candidate.props as Record<string, unknown>,
      data,
      ...(typeof candidate.style === 'object' && candidate.style !== null
        ? { style: candidate.style as Record<string, string> }
        : {}),
      version: DEFINITION_VERSION,
    },
  }
}