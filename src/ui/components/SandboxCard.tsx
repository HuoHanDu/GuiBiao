import { useEffect, useMemo, useRef } from 'react'
import type { SandboxProps } from '../../core/component'
import { SANDBOX_MAX_CHARS } from '../../core/component'
import {
  QueryRateLimiter,
  SANDBOX_QUERY_FAILURE_TEXT,
  parseSandboxQuery,
  parseSandboxScopes,
  tooBigResult,
} from '../../core/sandbox'
import { queryRows } from '../../shell/tauri'
import type { CardRenderProps } from './types'
import './SandboxCard.css'

/**
 * **HTML 沙箱组件**（M4′，规格 §5 / §6.1）。
 *
 * 安全边界就是这一行属性：`sandbox="allow-scripts"` —— **故意不给 `allow-same-origin`**。
 * 于是 iframe 落在一个"不透明源"（opaque origin）里：
 *   · 读不到主文档（`parent.document` 会抛 SecurityError）
 *   · 拿不到 cookie / localStorage / IndexedDB（不透明源的存储访问会被拒）
 *   · 调不到 Tauri 的命令（`window.__TAURI__` 压根不在它的作用域里）
 * 它和外壳唯一的通道是 `postMessage`，而且我们只**单向推数据**给它。
 *
 * 额外一层：文档里写了 CSP `default-src 'none'` —— 连网络请求都发不出去，
 * 所以就算有人在 HTML 里塞了 `fetch('http://evil')`，也传不走任何东西。
 *
 * 这里**不做**"沙箱可以随便查库"：规格 §5 说白名单 API 目前只有只读 query，
 * 而只读 query 也等于"能读你所有待办"，所以第一版只把**这张卡片自己声明的 data**
 * 推给它。要开放更多，得先想清楚怎么让用户看懂"这个组件能读到什么"。
 */

/** 我们能给沙箱的、来自 design token 的变量名（不硬编码颜色值）。 */
const TOKEN_NAMES = [
  '--gb-paper',
  '--gb-surface',
  '--gb-paper-sunken',
  '--gb-hover',
  '--gb-ink',
  '--gb-ink-soft',
  '--gb-ink-faint',
  '--gb-hairline',
  '--gb-hairline-strong',
  '--gb-accent',
  '--gb-accent-soft',
  '--gb-warn',
  '--gb-alert',
  '--gb-ok',
  '--gb-font-body',
  '--gb-font-display',
  '--gb-font-data',
  '--gb-text-xs',
  '--gb-text-sm',
  '--gb-text-md',
  '--gb-text-lg',
  '--gb-text-xl',
  '--gb-text-2xl',
  '--gb-radius',
  '--gb-space-1',
  '--gb-space-2',
  '--gb-space-3',
  '--gb-space-4',
  '--gb-scroll-thumb',
  '--gb-scroll-thumb-hover',
  '--gb-scroll-track',
  '--gb-scroll-size',
]

/** 从主文档读出令牌的**当前值**（这样明暗两套主题自动跟着变，不用在这儿抄一份颜色表）。 */
function collectTokens(): string {
  const style = getComputedStyle(document.documentElement)
  return TOKEN_NAMES.map((name) => `${name}: ${style.getPropertyValue(name).trim()};`).join('\n')
}

/** 同一批令牌的"对象版"：运行时换主题要整批发给沙箱。 */
function collectTokenMap(): Record<string, string> {
  const style = getComputedStyle(document.documentElement)
  const tokens: Record<string, string> = {}
  for (const name of TOKEN_NAMES) tokens[name] = style.getPropertyValue(name).trim()
  return tokens
}

/** 防止用户 CSS 里的 `</style>` 提前闭合样式标签、在运行时脚本之前注入任意 HTML。 */
function escapeStyleContent(css: string): string {
  return css.replace(/<\/style/gi, '<\\/style')
}

/** 组装沙箱文档：令牌 → 用户 CSS → 用户 HTML → 一个只负责收数据的极小运行时。 */
function buildDocument(html: string, css: string): string {
  const safeCss = escapeStyleContent(css)
  return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src data:">
<!--
  安全说明（实测结论，不是猜测）：
  WebView2 会把 Tauri 的初始化脚本注入到每一个子框架，所以沙箱里其实看得见
  __TAURI_INTERNALS__ 与 ipc 这两个对象——但它们的属性是 configurable=false、writable=false，
  【删不掉、也改不了】（我们试过 delete，返回 false）。
  实测：在沙箱里调 invoke("count_rows") 会一直挂着不返回（IPC 请求被下面的 CSP 挡死），
  另外 eval 与 new Function 直接被拒（CSP 不含 unsafe-eval）。
  换句话说：这条路今天走不通，但守住它的不是"删掉入口"，而是 CSP 与不透明源。
  要更硬的保证，得给命令加"只有主窗口拿得到的令牌"——已记进规格的残余风险一节。
-->
<style>
  :root {
${collectTokens()}
  }
  html, body { margin: 0; padding: 0; }
  /*
   * **排版默认值**（卡片不写 CSS 也像样）
   *
   * 这些值全部来自令牌，所以主题编辑器一改、明暗一切换，卡片自动跟着变。
   * 卡片想覆盖就自己写 CSS：它的 <style> 排在这段默认样式**之后**，天然能盖住。
   *
   * ⚠️ 这段注释里**绝不能出现**标签名带斜杠的写法（比如 style 的闭合标签）：
   * 那会被 HTML 解析器当成样式块的结束，后面的 CSS 就变成页面上的文字了（踩过一次）。
   */
  h1 { font-family: var(--gb-font-display); font-size: var(--gb-text-lg); margin: 0 0 .5rem; }
  h2 { font-family: var(--gb-font-display); font-size: var(--gb-text-md); margin: 0 0 .375rem; }
  h3 { font-family: var(--gb-font-body); font-size: var(--gb-text-sm); margin: 0 0 .25rem; color: var(--gb-ink-soft); }
  p { margin: 0 0 .5rem; line-height: 1.5; }
  p:last-child { margin-block-end: 0; }
  small, .gb-muted { color: var(--gb-ink-soft); font-size: var(--gb-text-xs); }
  a { color: var(--gb-accent); text-decoration: none; }
  a:hover { text-decoration: underline; }
  hr { border: 0; border-block-start: 1px solid var(--gb-hairline); margin: .5rem 0; }
  code, pre { font-family: var(--gb-font-data); font-size: var(--gb-text-xs); }
  pre { margin: 0; white-space: pre-wrap; overflow-wrap: anywhere; }
  ul, ol { margin: 0 0 .5rem; padding-inline-start: 1.1rem; }
  table { border-collapse: collapse; width: 100%; font-size: var(--gb-text-xs); }
  th { text-align: start; color: var(--gb-ink-soft); font-weight: 400; padding: 2px 4px; }
  td { padding: 2px 4px; border-block-start: 1px solid var(--gb-hairline); }
  /* 两个约定俗成的工具类，省得每张卡重复写 */
  .gb-value { font-family: var(--gb-font-display); font-size: var(--gb-text-2xl); line-height: 1; }
  .gb-row { display: flex; align-items: baseline; gap: var(--gb-space-2); }
  .gb-grid { display: grid; gap: var(--gb-space-2); }
  body {
    padding: var(--gb-space-3);
    background: var(--gb-surface);
    color: var(--gb-ink);
    font-family: var(--gb-font-body);
    font-size: var(--gb-text-sm);
  }
  ::-webkit-scrollbar {
    width: var(--gb-scroll-size, 8px);
    height: var(--gb-scroll-size, 8px);
  }
  ::-webkit-scrollbar-track {
    background: var(--gb-scroll-track, transparent);
  }
  ::-webkit-scrollbar-thumb {
    border: 2px solid transparent;
    border-radius: 999px;
    background: var(--gb-scroll-thumb, var(--gb-hairline-strong));
    background-clip: padding-box;
  }
  ::-webkit-scrollbar-thumb:hover {
    background: var(--gb-scroll-thumb-hover, var(--gb-ink-faint));
    background-clip: padding-box;
  }
  ::-webkit-scrollbar-button {
    display: none;
  }
  ::-webkit-scrollbar-corner {
    background: transparent;
  }
</style>
<style>${safeCss}</style>
</head>
<body>
<!-- ⚠️ 顺序很重要：**运行时脚本必须在用户内容之前**。
     用户脚本经常一加载就调 gbQuery(...)；如果运行时排在后面，
     就会拿到 "gbQuery is not defined"（实测踩过：沙箱自报 gbQuery is not defined）。 -->
<script>
  // 这个脚本是外壳注入的：提供工具（收数据 / 主动查询 / 交还控制权）。
  // 用户自己的脚本写在下面的 HTML 里，它定义 window.gbRender(values) 来画。
  (function () {
    var listeners = []
    window.gbOnData = function (handler) { listeners.push(handler) }
    function deliver(values) {
      try {
        if (typeof window.gbRender === 'function') { window.gbRender(values) }
        for (var i = 0; i < listeners.length; i += 1) { listeners[i](values) }
      } catch (error) {
        console.error('[sandbox] 渲染出错：', error)
      }
    }
    // ── RPC：卡片可以主动问数据（P0）─────────────────────────────
    // 为什么需要它：gb:data 是"外壳替你取好了推过来"，只能拿声明里那几种；
    // 想查别的东西（分组、临时筛选）就得能"点菜"。id 用来配对并发请求。
    // 卡片里的右键：拦掉浏览器的默认菜单（作者报"卡片内部右键会调出 web 菜单"）。
    // 卡片是我们的界面，右键菜单也该归外壳管，不该露出 WebView 的"检查/另存为"。
    // 外壳刷新时：调用卡片注册的重读函数（没有注册就派发一个 DOM 事件，卡片可以监听）
    var refreshHandlers = []
    window.gbOnRefresh = function (handler) { if (typeof handler === 'function') refreshHandlers.push(handler) }
    window.addEventListener('message', function (event) {
      if (event.source !== window.parent) return
      if (!event.data || event.data.type !== 'gb:refresh') return
      for (var i = 0; i < refreshHandlers.length; i++) {
        try { refreshHandlers[i]() } catch (error) { /* 卡片的错不该拖垮别的 */ }
      }
      window.dispatchEvent(new CustomEvent('gb:refresh'))
    })
    // ── 主题热切换：外壳换了明暗/令牌，直接改 :root 上的 CSS 变量（不重载页面）──
    // 不加这段的话，切到亮色后卡片仍是暗的（srcdoc 里的令牌是创建那一刻的快照）。
    window.addEventListener('message', function (event) {
      if (event.source !== window.parent) return
      if (!event.data || event.data.type !== 'gb:theme' || !event.data.tokens) return
      var root = document.documentElement
      for (var name in event.data.tokens) {
        try { root.style.setProperty(name, event.data.tokens[name]) } catch (error) { /* 单个令牌失败不影响别的 */ }
      }
    })
    document.addEventListener('contextmenu', function (event) { event.preventDefault() })

    var nextId = 1
    var pending = {}
    window.gbQuery = function (spec) {
      var id = nextId++
      return new Promise(function (resolve, reject) {
        pending[id] = { resolve: resolve, reject: reject }
        parent.postMessage({ type: 'gb:query', id: id, spec: spec }, '*')
        setTimeout(function () {
          if (pending[id]) { delete pending[id]; reject(new Error('查询超时（8 秒）')) }
        }, 8000)
      })
    }
    window.addEventListener('message', function (event) {
      if (event.source !== window.parent) return
      var message = event.data
      if (!message) { return }
      if (message.type === 'gb:data') { deliver(message.values); return }
      if (message.type !== 'gb:result' && message.type !== 'gb:error') { return }
      var job = pending[message.id]
      if (!job) { return }
      delete pending[message.id]
      if (message.type === 'gb:result') { job.resolve(message.payload) }
      else { job.reject(new Error(message.message || '查询失败')) }
    })
    // 内容加载完之后再"先画一次空数据"并报告就绪（这两个动作依赖用户的脚本已就位）
    window.addEventListener('DOMContentLoaded', function () {
      deliver([])
      parent.postMessage({ type: 'gb:ready' }, '*')
    })
  })()
</script>
${html}
</body>
</html>`
}

export function SandboxCard({ definition, values, refreshToken }: CardRenderProps) {
  const iframeRef = useRef<HTMLIFrameElement | null>(null)
  /** 最新一份要推给沙箱的数据（iframe 就绪后补推用） */
  const payloadRef = useRef<unknown[]>([])
  const props = definition.props as SandboxProps
  const html = typeof props.html === 'string' ? props.html : ''
  const css = typeof props.css === 'string' ? props.css : ''
  const tooBig = html.length > SANDBOX_MAX_CHARS || css.length > SANDBOX_MAX_CHARS
  // 卡片声明的作用域（可省）；用 useMemo 稳住引用，避免父组件重渲染重建监听器与重置限流器
  const rawScopes = (props as { scopes?: unknown }).scopes
  const scopePolicy = useMemo(() => parseSandboxScopes(rawScopes), [rawScopes])
  const limiterRef = useRef<QueryRateLimiter | null>(null)
  if (limiterRef.current === null) limiterRef.current = new QueryRateLimiter()

  // 只有 html/css 真的变了才重建文档：否则每次 parent 重渲染都会让 iframe 重新加载
  // （一闪一闪，而且沙箱里的状态全丢）
  const srcDoc = useMemo(() => (tooBig ? '' : buildDocument(html, css)), [html, css, tooBig])

  /**
   * **数据 → 沙箱**（单向推）。两个时间点都要推：
   *   1. 数据变了；
   *   2. 沙箱说"我准备好了"（gb:ready）。
   *
   * 为什么第 2 条必须有：第一次加载时，父窗口的 effect 往往比 iframe 里的脚本**先跑**，
   * 那时候 `postMessage` 发出去没人收——数据就永远丢了，沙箱一直停在"等数据…"。
   * （实测踩到：一张 query 取数的沙箱卡进界面后一片空白，只有一句"等数据"。）
   */
  const payload = useMemo(
    () =>
      values.map((binding) => ({
        shape: binding.shape,
        ...(binding.shape === 'number'
          ? { value: binding.value, unit: binding.unit, source: binding.source }
          : { rows: binding.rows, columns: binding.columns, source: binding.source }),
      })),
    [values],
  )

  // 外壳「刷新」时通知沙箱：让它自己重新 gbQuery（有些卡片不靠 payload）
  useEffect(() => {
    if (refreshToken === undefined) return
    iframeRef.current?.contentWindow?.postMessage({ type: 'gb:refresh', token: refreshToken }, '*')
  }, [refreshToken])

  useEffect(() => {
    payloadRef.current = payload
    iframeRef.current?.contentWindow?.postMessage({ type: 'gb:data', values: payload }, '*')
  }, [payload, srcDoc])

  /**
   * **主题热切换**：外观/主题覆盖一变，把新的令牌整批推给沙箱。
   *
   * 为什么不能只靠重建 srcdoc：srcdoc 变了 iframe 会整页重载，卡片里的状态、滚动位置全丢。
   * 所以初始令牌写在 srcdoc 里（首帧就对），之后的变化用 postMessage 打补丁。
   * 监听的三个信号：`data-appearance`（明暗切换）、`style`（主题编辑器改令牌）。
   */
  useEffect(() => {
    const push = () => {
      iframeRef.current?.contentWindow?.postMessage(
        { type: 'gb:theme', tokens: collectTokenMap() },
        '*',
      )
    }
    push()
    const observer = new MutationObserver(push)
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-appearance', 'style'],
    })
    return () => observer.disconnect()
  }, [srcDoc])

  /**
   * **沙箱主动请求数据（只读 RPC）**。
   *
   * 沙箱彻底无网（不再提供 gbFetch / gbWrite，外部数据采集统一由内核定时采集器完成）。
   * 这里只认这张卡片自己的 iframe（event.source）；请求先过 parseSandboxQuery 白名单，
   * 再走 Rust 侧 query_rows 复检表/列/过滤，最后按 id 回给沙箱。
   * 配额：条数上限、5 秒窗口内请求次数上限（跨渲染持久化）、结果体积上限。
   */
  useEffect(() => {
    const handleRequest = (event: MessageEvent) => {
      const message = event.data as { type?: unknown; id?: unknown; spec?: unknown } | null
      if (message === null || message.type !== 'gb:query') return
      // 只认自己这个 iframe：别的窗口（哪怕是主文档）发来的请求一律不理
      if (event.source !== iframeRef.current?.contentWindow) return
      const id = typeof message.id === 'number' ? message.id : -1
      const reply = (payload: unknown) =>
        iframeRef.current?.contentWindow?.postMessage(payload, '*')

      const parsed = parseSandboxQuery(message.spec, scopePolicy)
      if (!parsed.ok) {
        reply({ type: 'gb:error', id, message: SANDBOX_QUERY_FAILURE_TEXT[parsed.reason] })
        return
      }
      if (!limiterRef.current!.take()) {
        reply({ type: 'gb:error', id, message: '查询频率超出限制：每 5 秒最多允许 20 次请求。' })
        return
      }

      void queryRows(parsed.query)
        .then((result) => {
          if (tooBigResult(result.rows)) {
            reply({ type: 'gb:error', id, message: '查询结果体积超出 256 KiB 上限，请减少返回条数。' })
            return
          }
          reply({ type: 'gb:result', id, payload: result })
        })
        .catch((error: unknown) => {
          reply({
            type: 'gb:error',
            id,
            message: error instanceof Error ? error.message : String(error),
          })
        })
    }
    window.addEventListener('message', handleRequest)
    return () => window.removeEventListener('message', handleRequest)
  }, [scopePolicy])

  // 沙箱就绪 → 把最新一份补推过去（解决上面说的"先推后挂"竞态）
  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      const message = event.data as { type?: unknown } | null
      if (message === null || message.type !== 'gb:ready') return
      if (event.source !== iframeRef.current?.contentWindow) return
      iframeRef.current?.contentWindow?.postMessage(
        { type: 'gb:data', values: payloadRef.current },
        '*',
      )
    }
    window.addEventListener('message', handleMessage)
    return () => window.removeEventListener('message', handleMessage)
  }, [srcDoc])

  if (tooBig) {
    return (
      <div className="sandbox__problem">
        该沙箱组件的 HTML/CSS 体积超出 {Math.round(SANDBOX_MAX_CHARS / 1024)} KiB 上限，已中止渲染以保障同步性能。
      </div>
    )
  }

  return (
    <iframe
      ref={iframeRef}
      className="sandbox__frame"
      title={definition.title ?? '沙箱组件'}
      // ⚠️ 安全边界：只给 allow-scripts，**绝不给** allow-same-origin
      sandbox="allow-scripts"
      srcDoc={srcDoc}
    />
  )
}
