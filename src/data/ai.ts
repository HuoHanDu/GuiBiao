import { ALL_COMPONENT_TYPES, DEFINITION_FAILURE_TEXT, parseDefinition } from '../core/component'
import type { ComponentDefinition } from '../core/component'
import * as shell from '../shell/tauri'

/**
 * **AI 出提案**（M3′）。
 *
 * 规矩（规格 §6.1 / §6.2）：
 *   · AI 产出的是**数据**——一份 `ComponentDefinition` JSON，不是代码；
 *   · 它**不写库**：拿到之后交给变更卡片（`ui/components/ChangeProposal`）给人看 diff，
 *     点了确认才落库；
 *   · 密钥只在本机（Rust 读文件；这里只拿到"要发什么"，不落日志）。
 *
 * 传输复用同步那套：`shell.syncHttp` → Rust 的 `reqwest`，所以**没有 CORS 问题**，
 * 也不需要给 WebView 任何网络权限。
 */

export type AiProposal =
  | { ok: true; definition: ComponentDefinition; raw: string }
  | { ok: false; reason: string; raw: string }

/**
 * 给模型的**说明书**：写清有哪些组件类型、各自的 props、以及 `data` 绑定的四种形状。
 *
 * 为什么要这么细：我们这边有 `parseDefinition` 这道硬校验，模型写歪一点就会被拒。
 * 与其事后反复纠正，不如一开始把规则写清楚——这也是"AI 产出数据"能安全落地的前提。
 */
export const DEFINITION_SPEC = `你是「圭表」个人工作台的组件生成器。只输出 JSON，不要解释、不要 markdown 代码块。

一份组件定义（ComponentDefinition）的形状：
{
  "id": "字符串，形如 <类型>-<8位随机>，例如 list-a1b2c3d4",
  "type": "metric|progress|countdown|text|list|table|calendar|button",
  "title": "卡片标签名（中文，简短）",
  "props": { ... 取决于 type ... },
  "data": [ ... 取数声明，可以为空数组 ... ],
  "version": 1
}

各类型的 props：
- metric     { "label": "数字上方的说明" }
- progress   { "label": "说明", "max": 100 }
- countdown  { "label": "说明", "target": "YYYY-MM-DD" }   （target 可省略）
- text       { "text": "正文，可含换行" }
- list       { "label": "说明", "titleColumn": "title", "metaColumn": "due_at_us", "emptyText": "没有数据时说什么" }
- table      { "label": "说明", "emptyText": "..." }
- calendar   { "label": "说明", "maxPerDay": 2 }
- button     { "label": "按钮文字", "action": { "kind": "new-task" } }   （kind 只能是 new-task 或 refresh）

取数声明 data[] 只能是下面五种之一：
1. { "kind": "static",    "value": 数字, "unit": "单位(可省)" }
2. { "kind": "count",     "table": "area|task|event|component" }
3. { "kind": "days-until","date": "YYYY-MM-DD" }
4. { "kind": "expr",      "source": "表达式字符串", "unit": "单位(可省)" }
5. { "kind": "query",     "table": "area|task|event|component", "filter": "all|open|done|upcoming|past",
                          "orderBy": "列名", "descending": false, "limit": 20, "rangeColumn": "时间列(可省)" }

可用的表与列（只能用这些名字）：
- task : id, title, due_at_us, is_hard, priority, completed_at_us, area_id, created_at_us, updated_at_us
- event: id, title, start_at_us, end_at_us, area_id, created_at_us, updated_at_us
- area : id, name, created_at_us, updated_at_us
- component : id, type, title, created_at_us, updated_at_us
- task 的命名过滤：open（没完成）、done（已完成）；event 的命名过滤：upcoming（未结束）、past（已过去）

表达式可以用的函数（白名单，只有这些）：
now(), today(), date("YYYY-MM-DD"), add_days(日期, 天数), days_between(日期, 日期),
year(日期), month(日期), day(日期), format_date(日期, 格式), month_start(日期),
days_in_month(日期), abs(数), round(数), floor(数), ceil(数), min(数, 数), max(数, 数),
number(文本), text(值), if(条件, 甲, 乙)`

/** 从模型输出里抠出 JSON（它常常会包一层 ```json 代码块，或者前后加一句话）。 */
export function extractJson(text: string): string | null {
  const fenced = /```(?:json)?\s*([\s\S]*?)```/i.exec(text)
  const candidate = fenced?.[1] ?? text
  const start = candidate.indexOf('{')
  const end = candidate.lastIndexOf('}')
  if (start === -1 || end === -1 || end <= start) return null
  return candidate.slice(start, end + 1)
}

/**
 * 让 AI 按一句话产出一份组件定义（**只产出，不落库**）。
 *
 * 返回三种结果：
 *   · `ok: true`  → 定义通过了 `parseDefinition` 的全部校验，可以直接进变更卡片；
 *   · `ok: false` → 模型写歪了/没给 JSON，`reason` 是人话（把原文也带回去好排查）；
 *   · 抛错        → 网络/凭据层面的问题（人话消息）。
 */
export async function askAiForDefinition(prompt: string): Promise<AiProposal> {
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
      max_tokens: 1200,
      messages: [
        { role: 'system', content: DEFINITION_SPEC },
        { role: 'user', content: text },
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
    const parsed = JSON.parse(bodyText) as {
      choices?: { message?: { content?: string } }[]
    }
    content = parsed.choices?.[0]?.message?.content ?? ''
  } catch {
    return { ok: false, reason: '模型服务的响应不是 JSON', raw: bodyText.slice(0, 400) }
  }

  const json = extractJson(content)
  if (json === null) {
    return { ok: false, reason: '模型没有给出 JSON（可能只说了句话）', raw: content }
  }

  const parsed = parseDefinition(json, ALL_COMPONENT_TYPES)
  if (!parsed.ok) {
    return {
      ok: false,
      reason: `这份定义用不了：${DEFINITION_FAILURE_TEXT[parsed.reason]}`,
      raw: json,
    }
  }
  return { ok: true, definition: parsed.definition, raw: json }
}
