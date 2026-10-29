// 用真实采集数据离屏跑「订阅额度」卡片，检查它渲染成什么
const fs = require('node:fs')
const vm = require('node:vm')
const path = require('node:path')
const os = require('node:os')
const { execFileSync } = require('node:child_process')

const dump = `
import sqlite3, os, json
path = os.path.join(os.environ['APPDATA'], 'com.huohandu.guibiao', 'guibiao.sqlite')
conn = sqlite3.connect(f'file:{path}?mode=ro', uri=True)
html = json.loads(conn.execute("SELECT props_json FROM component WHERE id='card-opencode-usage' AND deleted_at_us IS NULL").fetchone()[0]).get('html','')
rows = [{'source': s, 'payload_json': p} for (s, p) in conn.execute("SELECT source, payload_json FROM collector_row WHERE deleted_at_us IS NULL").fetchall()]
conn.close()
print(json.dumps({'html': html, 'rows': rows}))
`
const dumpPath = path.join(os.tmpdir(), 'gb-quota.py')
fs.writeFileSync(dumpPath, dump, 'utf8')
const raw = execFileSync('python', [dumpPath], { encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 })
fs.unlinkSync(dumpPath)
const { html, rows } = JSON.parse(raw)

const scriptMatch = html.match(/<script>([\s\S]*?)<\/script>/)
if (!scriptMatch) throw new Error('卡片里没有 script')
const code = scriptMatch[1]

const nodes = {}
const makeNode = (id) => ({ id, innerHTML: '', textContent: '', addEventListener() {} })
nodes.root = makeNode('root')

const sandbox = {
  document: { getElementById: (id) => nodes[id] ?? makeNode(id), addEventListener() {} },
  console,
  setTimeout,
  setInterval: () => 0,
  clearInterval: () => {},
  Date,
  JSON,
  Number,
  String,
  Math,
  isFinite,
  isNaN,
  gbQuery: async () => ({ rows }),
}
sandbox.window = sandbox
sandbox.globalThis = sandbox

vm.createContext(sandbox)
vm.runInContext(code, sandbox, { timeout: 5000 })

setTimeout(() => {
  const out = String(nodes.root.innerHTML)
  const labels = [...out.matchAll(/class="label">([^<]+)</g)].map((m) => m[1])
  const resets = [...out.matchAll(/class="reset">([^<]+)</g)].map((m) => m[1])
  const pcts = [...out.matchAll(/class="pct"[^>]*>([^<]+)</g)].map((m) => m[1])
  const widths = [...out.matchAll(/class="fill" style="inline-size:([^";]+)/g)].map((m) => m[1])
  console.log('标签  :', labels)
  console.log('重置  :', resets)
  console.log('百分比:', pcts)
  console.log('条宽  :', widths)
  console.log('有刻度:', (out.match(/class="tick"/g) ?? []).length, '条')
  console.log('有英文残留:', /Rolling|Weekly|Monthly|Limits|used/i.test(out))
}, 400)
