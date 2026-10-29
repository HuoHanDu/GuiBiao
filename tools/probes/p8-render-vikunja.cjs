// 把卡片里的脚本抽出来，用真实数据跑一遍，看它到底渲染成什么
const fs = require('node:fs')
const vm = require('node:vm')
const path = require('node:path')
const os = require('node:os')
const { execFileSync } = require('node:child_process')

// ① 从库里取 card HTML 与真实采集数据（用 python 导出，避免在 node 里装 sqlite）
const dump = `
import sqlite3, os, json
path = os.path.join(os.environ['APPDATA'], 'com.huohandu.guibiao', 'guibiao.sqlite')
conn = sqlite3.connect(f'file:{path}?mode=ro', uri=True)
html = json.loads(conn.execute("SELECT props_json FROM component WHERE id='card-vikunja-tasks' AND deleted_at_us IS NULL").fetchone()[0]).get('html','')
rows = [
  {'source': 'vk-tasks', 'payload_json': p}
  for (p,) in conn.execute("SELECT payload_json FROM collector_row WHERE source='vk-tasks' AND deleted_at_us IS NULL").fetchall()
]
rows += [
  {'source': 'vk-projects', 'payload_json': p}
  for (p,) in conn.execute("SELECT payload_json FROM collector_row WHERE source='vk-projects' AND deleted_at_us IS NULL").fetchall()
]
conn.close()
print(json.dumps({'html': html, 'rows': rows}))
`
const dumpPath = path.join(os.tmpdir(), 'gb-dump.py')
fs.writeFileSync(dumpPath, dump, 'utf8')
const raw = execFileSync('python', [dumpPath], { encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 })
fs.unlinkSync(dumpPath)
const { html, rows } = JSON.parse(raw)

// ② 取出 <script> 内容
const scriptMatch = html.match(/<script>([\s\S]*?)<\/script>/)
if (!scriptMatch) throw new Error('卡片里没有 script')
const code = scriptMatch[1]

// ③ 极简 DOM 桩
const nodes = {}
const makeNode = (id) => ({
  id,
  textContent: '',
  innerHTML: '',
  attrs: {},
  addEventListener() {},
  setAttribute(name, value) { this.attrs[name] = value },
  removeAttribute() {},
  toggleAttribute() {},
  querySelector() { return null },
  dispatchEvent() {},
})
for (const id of ['list', 'byTime', 'byGroup', 'all', 'openOnly', 'count']) nodes[id] = makeNode(id)

const sandbox = {
  document: {
    getElementById: (id) => nodes[id] ?? makeNode(id),
    addEventListener() {},
  },
  parent: { postMessage() {} },
  console,
  setTimeout,
  setInterval: () => 0,
  clearInterval: () => {},
  Intl,
  Date,
  JSON,
  Number,
  String,
  Math,
  isNaN,
  // 桩也要遵守 where：否则"两个来源各查一次"会把全部行返回两遍，看起来像有重复行
  gbQuery: async (spec) => {
    const where = spec && spec.where ? spec.where : null
    const filtered = where === null ? rows : rows.filter((row) => Object.entries(where).every(([key, value]) => row[key] === value))
    return { rows: filtered }
  },
}
sandbox.window = sandbox
sandbox.globalThis = sandbox

vm.createContext(sandbox)
vm.runInContext(code, sandbox, { timeout: 5000 })

// load() 是异步的：等一拍再看结果
setTimeout(() => {
  const list = nodes['list']
  console.log('--- 状态 ---')
  console.log('count 文本:', JSON.stringify(nodes['count']?.textContent))
  console.log('--- 渲染出的 HTML（前 600 字）---')
  const text = String(list.innerHTML)
  console.log(text.slice(0, 600))
  console.log('--- 出现 "-" 次数:', (text.match(/class="date">-/g) ?? []).length)
  console.log('--- 出现数字日期次数:', (text.match(/class="date">\d\d-\d\d</g) ?? []).length)
}, 400)
