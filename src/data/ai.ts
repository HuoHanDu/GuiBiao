import { CARD_TYPES } from '../core/catalog'
import { ALL_COMPONENT_TYPES, DEFINITION_FAILURE_TEXT, parseDefinition } from '../core/component'
import type { ComponentDefinition } from '../core/component'
import { PROPOSAL_FAILURE_TEXT, parseProposal } from '../core/proposal'
import type { LayoutOp, PanelSnapshot, TaskSnapshot, TaskWriteOp } from '../core/proposal'
import * as shell from '../shell/tauri'

/**
 * **AI 出提案**（M3′）。
 *
 * 规矩（规格 §6.1 / §6.2）：
 *   · AI 产出的是**数据**——一份提案 JSON，不是代码；
 *   · 它**不写库**：拿到之后交给变更卡片给人看 diff，点了确认才落库；
 *   · 密钥只在本机（Rust 读文件；这里只拿到"要发什么"，不落日志）。
 *
 * 传输复用同步那套 `shell.syncHttp`（走 Rust 的 reqwest），所以没有 CORS 问题。
 */

/**
 * **已经通过校验**的提案（可以直接进复审阶段）。
 *
 * 和 `core/proposal.ts` 里那个 `Proposal` 的区别：那个是"刚从 JSON 解析出来、形状还对"，
 * 这里的 `definition` 已经过了 `parseDefinition` 的全套校验，是**可用的**组件定义。
 */
export type ValidatedProposal =
  | { kind: 'definition'; definition: ComponentDefinition }
  | { kind: 'write'; operations: TaskWriteOp[] }
  | { kind: 'layout'; operations: LayoutOp[] }

export type AiProposalResult =
  | { ok: true; proposal: ValidatedProposal }
  | { ok: false; reason: string; raw: string }

/** 一次提问最多带多少条待办给模型看（太多会挤掉别的上下文）。 */
const MAX_CONTEXT_TASKS = 60

/**
 * 给模型的**说明书**。
 *
 * 为什么写得这么细：我们这边有两道硬校验（`parseDefinition` 与 `parseProposal`），
 * 模型写歪一点就会被拒。与其事后反复纠正，不如一开始把规则、可用名字、真实 id 都给全。
 */
export const PROPOSAL_SPEC = `你是「圭表」个人工作台的助手。用户会说一句话，你要把它变成一份**提案 JSON**。
只输出 JSON，不要解释、不要 markdown 代码块。

提案只有两种，顶层用 kind 区分：

一、kind = "write"（改数据：待办）
{
  "kind": "write",
  "operations": [ ...最多 10 条... ]
}
可用的 operation：
- { "op": "create-task", "title": "标题", "due": "YYYY-MM-DD 或 null" }
- { "op": "set-task-done", "taskId": "必须用下面给出的真实 id", "done": true|false }
- { "op": "update-task", "taskId": "真实 id", "title": "新标题（可选）", "due": "YYYY-MM-DD 或 null（可选）" }

二、kind = "definition"（新建或修改一张卡片）
{
  "kind": "definition",
  "definition": {
    "id": "形如 <type>-<8位随机>，例如 list-a1b2c3d4",
    "type": "${CARD_TYPES.join('|')}",
    "title": "卡片标签名（中文，简短）",
    "props": { ... 取决于 type ... },
    "data": [ ... 取数声明，可以为空数组 ... ],
    "version": 1
  }
}

三、kind = "layout"（调布局）
{
  "kind": "layout",
  "operations": [ ...最多 10 条... ]
}
可用的 operation：
- { "op": "move-panel", "panelId": "真实格子 id", "referencePanelId": "真实格子 id",
    "direction": "left|right|above|below|within" }   （within = 叠成同一格的标签页）
- { "op": "open-panel", "panelId": "真实格子 id" }     （把关掉的格子重新打开）
注意：只能挪动/打开**下面列出的真实格子**；改大小不在此列（那是拖动的事）。

各类型卡的 props：
- metric     { "label": "数字上方的说明" }
- progress   { "label": "说明", "max": 100 }
- countdown  { "label": "说明", "target": "YYYY-MM-DD" }
- text       { "text": "正文，可含换行" }
- list       { "label": "说明", "titleColumn": "title", "metaColumn": "due_at_us", "emptyText": "没有数据时说什么" }
- table      { "label": "说明", "emptyText": "..." }
- calendar   { "label": "说明", "maxPerDay": 2 }
- button     { "label": "按钮文字", "action": { "kind": "new-task" } }   （kind 只能是 new-task 或 refresh）
- value      { "unit": "单位(可省)", "digits": 0, "size": "sm|md|lg|xl", "tone": "ink|soft|accent|ok|alert", "align": "left|center|right" }
             ← **原子件**：只显示一个数字（没有标签、没有来源行）
- bar        { "max": 100, "tone": "ink|soft|accent|ok|alert", "thickness": 6, "showValue": "none|right|inside" }
             ← **原子件**：只画一条进度条
             说明：作者要的"本月已用 23% + 进度条"应当用 **4 块原子**拼出来
             （文本「本月已用」＋ value「23」＋ bar ＋ 可选的文本「来源：…」），
             而不是用 progress 那种把四样捆在一起的成品卡。
- ring       { "max": 100, "thickness": 10, "tone": "accent", "showValue": "none|center", "unit": "%" }
             ← **圆环进度**：取一个数字，画成环
- pie        { "groupColumn": "列名", "showLegend": true }
             ← **饼图**：把查询回来的行按某一列聚成几块（比如按 priority 看分布）
- stack      { "children": [ …最多 20 块… ] }   ← **复合卡片**：一张卡里叠放多块
             每块是：{ "id": "卡内唯一，如 c1", "kind": "text|metric|progress|countdown|list|table|calendar|button|sandbox",
                       "box": { "x": 0, "y": 0, "w": 100, "h": 20 }, "props": {…}, "data": [...] }
             · box 是**百分比**（0–100）：x/y 是左上角位置，w/h 是宽高
             · 每块还可以带 style：{ "background": "none|paper|sunken|accent-soft",
               "opacity": "1|0.85|0.6|0.35" } —— 这是**这一块所占区域**的背景/透明度
             · 整张卡的背景/透明度写在定义顶层 style：{ "background": …, "opacity": … }
             · 每块有自己的 props 与 data（所以"多个平台的用量"＝多块各自一条取数）
             · 复合卡片**自己**的 data 是空数组
- sandbox    { "html": "一段 HTML（必填）", "css": "附加样式（可选）" }
             · 它跑在 iframe 沙箱里：读不到用户的库、没有网络、不能用 eval
             · HTML 里定义 window.gbRender(values) 来画；values[i] 是第 i 条取数的结果
               （数字形如 {shape:"number", value, unit, source}；行形如 {shape:"rows", rows, columns, source}）
             · 只能用行内样式或 <style>；外部链接/图片会被 CSP 拦掉
             · html 与 css 各自不能超过 64 KiB
             · **颜色 / 字号 / 圆角 / 间距一律用设计令牌变量**，不要写死十六进制或 px 字号：
               文字 var(--gb-ink) / 次要文字 var(--gb-ink-soft) / 纸面 var(--gb-paper) /
               凹面 var(--gb-paper-sunken) / 分隔线 var(--gb-hairline) / 强调 var(--gb-accent) /
               警示 var(--gb-alert) / 正文 var(--gb-font-body) / 数字与代码 var(--gb-font-data)；
               字号用 var(--gb-text-xs) / -sm / -md / -lg
               （写死颜色会在暗色主题下变成一块刺眼的白板）

取数声明 data[] 只能是这五种之一：
1. { "kind": "static",    "value": 数字, "unit": "单位(可省)" }
2. { "kind": "count",     "table": "area|task|event|component", "filter": "all|open|done|upcoming|past(可省)" }
3. { "kind": "days-until","date": "YYYY-MM-DD" }
4. { "kind": "expr",      "source": "表达式字符串", "unit": "单位(可省)" }
5. { "kind": "sum",       "table": "area|task|event|component", "column": "数值列名", "filter": "all|open|done|upcoming|past(可省)" }
                          ← **某一列求和**（金额、时长、次数这类"加起来是多少"都用它）。
                            column 必须是上面列出的**数值列**（kind=int 的），文本/时间列不能求和
6. { "kind": "ratio",     "numerator": { "table": "task", "filter": "open" },
                          "denominator": { "table": "task", "filter": "all" }, "percent": true }
                          ← **占比/百分比**：分子÷分母×100。凡是"占多少比例""完成率""达成率"都用它，
                            不要拿两个独立的 count 凑（那样进度条的满格没法对上）
7. { "kind": "query",     "table": "area|task|event|component", "filter": "all|open|done|upcoming|past",
                          "orderBy": "列名", "descending": false, "limit": 20, "rangeColumn": "时间列(可省)" }

可用的表与列（只能用这些名字）：
- task : id, title, due_at_us, is_hard, priority, completed_at_us, area_id, created_at_us, updated_at_us
- event: id, title, start_at_us, end_at_us, area_id, created_at_us, updated_at_us
- area : id, name, created_at_us, updated_at_us
- component : id, type, title, created_at_us, updated_at_us
命名过滤：task 的 open / done；event 的 upcoming / past。

表达式白名单函数：
now(), today(), date("YYYY-MM-DD"), add_days(日期, 天数), days_between(日期, 日期),
year(日期), month(日期), day(日期), format_date(日期, 格式), month_start(日期),
days_in_month(日期), abs(数), round(数), floor(数), ceil(数), min(数, 数), max(数, 数),
number(文本), text(值), if(条件, 甲, 乙)

**采集器（抓外部数据）这么写**：
- 卡片 props 写 { "role": "collector", "allowHosts": ["api.example.com"] }；
  不写 allowHosts 就没有联网权限（沙箱本身也无网络，抓取一律由内核代发）。
- 在 HTML 里：const res = await gbFetch("https://api.example.com/xx")  → { status, contentType, text }；
  再用 await gbWrite("my-source", [{ ... }]) 把结果写进本地库（表由内核写死）。
- 抓回来的数据在 collector_row 表里，普通卡片用 gbQuery({ table: "collector_row" }) 读。
- 注意：①只有 http/https；②响应 ≤512 KiB；③10 秒超时；④域名必须在 allowHosts 里，
  否则内核会拒绝（错误信息是中文）。
**沙箱卡片可以主动查数据（gbQuery）**：
- 在 sandbox 的 HTML 里可以写：const data = await gbQuery({ table: "task", filter: "open", columns: ["title","due_at_us"], limit: 50 })
  返回 { columns, rows }；失败会 reject（错误信息是中文）。
- 可查的四张表：area / task / event / component；columns 必须是白名单列；limit ≤ 200；
  5 秒内最多 20 次查询。
- 想更安全/更明确，可以在 sandbox 的 props 里写 scopes：
  { "scopes": [{ "table": "task", "columns": ["title"] }] } —— 声明后只能读这些列。
- 沙箱没有网络（CSP default-src none），所以"读库 + 画图"完全可以在沙箱里闭环。
**复杂计算怎么办（重要）**：
- 简单聚合（数行数 / 整列求和 / 两个计数相除）用 count / sum / ratio；
- **更复杂的聚合**（平均、分组、加权、按时间窗筛选后求和）**不要写死数字**，
  改用 sandbox 组件 + 一份 query 取数：把行交给它，在 HTML 里的 JS 自己算。
  沙箱通过 window.gbRender(values) 拿到数据，values[i].shape === "rows" 时 values[i].rows 就是行数组；
  算完自己画（可以用 SVG/CSS，颜色用 var(--gb-accent) 这些令牌）。
- 沙箱只能收到**它自己 data 声明取来的数据**，读不到库、也不能联网（CSP default-src none）。
**取数优先规则（很重要）**：
- 只要这个数字**能从库里算出来**，就必须用 count / query / days-until / expr，
  不要把数字写死成 static；
- 例如「显示未完成待办数」→ { "kind": "count", "table": "task", "filter": "open" }
  （**不要**写 { "kind": "static", "value": 7 }）；
- 只有当数字来自**库外的固定事实**（用户明确说「一共 30 天」「预算 5000」）时才用 static；
- 拿不准库里有什么时，看下面给的「数据现状」，不要猜。
判断规则：
- 用户说的是"勾掉/完成/改时间/记一条"这类**改数据**的事 → kind = "write"
- 用户说的是"加一张卡/做个看板/显示个数字"这类**加东西看**的事 → kind = "definition"
- 改数据时**只能引用下面给出的真实 id**，不要自己编 id；找不到对应待办就不要硬写。`

/** 兼容旧名字：只要一份组件定义（老探针还在用）。 */
export const DEFINITION_SPEC = PROPOSAL_SPEC

/** 从模型输出里抠出 JSON（它常常会包一层 ```json 代码块，或者前后加一句话）。 */
export function extractJson(text: string): string | null {
  const fenced = /```(?:json)?\s*([\s\S]*?)```/i.exec(text)
  const candidate = fenced?.[1] ?? text
  const start = candidate.indexOf('{')
  const end = candidate.lastIndexOf('}')
  if (start === -1 || end === -1 || end <= start) return null
  return candidate.slice(start, end + 1)
}

/** 一张表有多少行（给模型看的"数据现状"）。 */
export type TableCount = { table: string; count: number }

/**
 * 把"库里现在有什么"压成一小段。
 *
 * 为什么需要它：模型不知道库里有没有数据，就容易把数字**写死**（`static`），
 * 或者编造一个"看起来合理"的列名。给它真实的行数，它才会写 `count` 这类真取数。
 */
export function describeLibraryContext(
  counts: readonly TableCount[],
  openTasks: number | null,
): string {
  if (counts.length === 0) return '数据现状：暂无（读不到表的行数）。'
  const lines = counts.map((item) => `${item.table} ${item.count} 行`)
  const extra = openTasks === null ? '' : `；其中未完成待办 ${openTasks} 条`
  return `数据现状（真实行数，可用于 count 取数）：${lines.join('、')}${extra}`
}

/** 把当前待办压成"给模型看的一小段"，带上真实 id。 */
export function describeTaskContext(tasks: readonly TaskSnapshot[]): string {
  if (tasks.length === 0) return '当前没有任何待办。'
  const lines = tasks
    .slice(0, MAX_CONTEXT_TASKS)
    .map(
      (task) =>
        `${task.id}｜${task.title}｜${task.done ? '已完成' : '未完成'}｜${task.due ?? '没有截止'}`,
    )
  return `当前待办（格式：id｜标题｜状态｜截止）：\n${lines.join('\n')}`
}

/** 把当前工作台上的格子压成一小段（布局提案需要真实 id）。 */
export function describePanelContext(panels: readonly PanelSnapshot[]): string {
  if (panels.length === 0) return '当前工作台上没有任何格子。'
  const lines = panels.slice(0, 40).map((panel) => `${panel.id}｜${panel.title}`)
  return `当前工作台格子（格式：id｜标题）：\n${lines.join('\n')}`
}

/**
 * 让 AI 按一句话产出一份提案（**只产出，不落库**）。
 *
 * `tasks` / `panels` 是当前库与工作台的**真实清单**：模型要引用真实 id 才可能写对。
 */
export async function askAiForProposal(
  prompt: string,
  tasks: readonly TaskSnapshot[],
  panels: readonly PanelSnapshot[] = [],
  library: { counts: readonly TableCount[]; openTasks: number | null } = {
    counts: [],
    openTasks: null,
  },
): Promise<AiProposalResult> {
  const text = prompt.trim()
  if (text === '') return { ok: false, reason: '先说一句你想要什么', raw: '' }

  const credentials = await shell.readAiCredentials()
  const response = await shell.syncHttp({
    method: 'POST',
    url: `${credentials.baseURL.replace(/\/$/, '')}/chat/completions`,
    headers: {
      'content-type': 'application/json',
      authorization: `Bearer ${credentials.apiKey}`,
    },
    body: JSON.stringify({
      model: credentials.model,
      temperature: 0.2,
      max_tokens: 1600,
      messages: [
        { role: 'system', content: PROPOSAL_SPEC },
        {
          role: 'user',
          content: `${describeLibraryContext(library.counts, library.openTasks)}\n\n${describeTaskContext(tasks)}\n\n${describePanelContext(panels)}\n\n用户说：${text}`,
        },
      ],
    }),
  })

  const bodyText = response.body
  if (response.status < 200 || response.status >= 300) {
    return {
      ok: false,
      reason: `模型服务返回 HTTP ${response.status}：${bodyText.slice(0, 200)}`,
      raw: bodyText,
    }
  }

  let content = ''
  try {
    const parsedBody = JSON.parse(bodyText) as { choices?: { message?: { content?: string } }[] }
    content = parsedBody.choices?.[0]?.message?.content ?? ''
  } catch {
    return { ok: false, reason: '模型服务的响应不是 JSON', raw: bodyText.slice(0, 400) }
  }

  const json = extractJson(content)
  if (json === null) {
    return { ok: false, reason: '模型没有给出 JSON（可能只说了句话）', raw: content }
  }

  const proposal = parseProposal(
    json,
    new Set(tasks.map((task) => task.id)),
    new Set(panels.map((panel) => panel.id)),
  )
  if (!proposal.ok) {
    return { ok: false, reason: PROPOSAL_FAILURE_TEXT[proposal.reason], raw: json }
  }

  // 定义类提案要再过一遍自家的定义校验（提案层的校验只管"形状对不对"）
  if (proposal.value.kind === 'definition') {
    const definition = parseDefinition(JSON.stringify(proposal.value.definition), ALL_COMPONENT_TYPES)
    if (!definition.ok) {
      return {
        ok: false,
        reason: `这份卡片定义用不了：${DEFINITION_FAILURE_TEXT[definition.reason]}`,
        raw: json,
      }
    }
    return { ok: true, proposal: { kind: 'definition', definition: definition.definition } }
  }

  return { ok: true, proposal: proposal.value }
}

/** 兼容旧探针：只要一份组件定义。 */
export async function askAiForDefinition(prompt: string): Promise<
  | { ok: true; definition: ComponentDefinition; raw: string }
  | { ok: false; reason: string; raw: string }
> {
  const result = await askAiForProposal(prompt, [])
  if (!result.ok) return result
  if (result.proposal.kind !== 'definition') {
    return { ok: false, reason: '模型给的是"改数据"的提案，不是一张卡片', raw: '' }
  }
  return { ok: true, definition: result.proposal.definition, raw: '' }
}
