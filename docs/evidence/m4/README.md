# M4′ 证据 · HTML 沙箱组件

规格 §5（安全边界）与 §6.1（"生成 HTML 沙箱组件"）。

## 01-sandbox-card.png —— 自己写的 HTML 变成一张卡

工作台里那张「沙箱演示」：HTML/CSS 都是写在组件定义里的字符串（可编辑、跟着同步走），
显示库里现有待办条数。**数字是外壳取好推进去的**——沙箱自己读不到库。

## 安全边界：实测出来的，不是"设计上应该"

探针往沙箱里塞一段会自证的 HTML，把结果 `postMessage` 出来
（`tools/probes/m4-sandbox-security.js`、`m4-sandbox-descriptor.js`）：

| 沙箱里的尝试 | 结果 |
|---|---|
| `parent.document` | `SecurityError` |
| `parent.location.href` | `SecurityError` |
| `localStorage` | `SecurityError` |
| `document.cookie` | `SecurityError` |
| `indexedDB.open` | `SecurityError` |
| `location.origin` | `"null"`（不透明源） |
| `fetch('http://localhost:1420/…')` | `TypeError`（CSP `default-src 'none'`） |
| `eval` / `new Function` | `EvalError`（CSP 不含 `unsafe-eval`） |
| `parent.postMessage` | **可用**（这是唯一的通道，且只能单向收数据） |

## 必须披露的残余风险

WebView2 会把 Tauri 的初始化脚本注入到**每一个**子框架，所以沙箱里看得见
`__TAURI_INTERNALS__` 与 `ipc`。实测它们的属性是 `configurable=false, writable=false`
——**删不掉、改不了**（`delete` 返回 `false`）。

能看见不等于能用：实测在沙箱里调

```
invoke('count_rows') → 一直挂着不返回（1.2 秒超时判负）
invoke('db_path')    → 同上
```

也就是说这条路今天走不通。但**守住它的不是"删掉入口"，而是 CSP 与不透明源**——
所以这条记成了规格里的残余风险（§17 D-124、§12 Q17），附了"给命令加主窗口令牌"的方案。

> ⚠️ 截图我**没能亲眼看**（模型不支持读图）：结论来自 DOM 读数与探针回报，图留给你核对视觉。
## 02-ai-sandbox-card.png —— AI 直接写出一张沙箱卡片

```
输入：给我加一张沙箱卡片：画一个歪歪扭扭的 hello，用大号字
diff：新沙箱组件「歪歪扭扭 hello」会加到「沙箱演示」那一格
      卡片名字 → 歪歪扭扭 hello
      类型     → sandbox
      html     → 一整套 <div> + <style> + <script>（模型自己写的动效）
确认 → 标签条多出「歪歪扭扭 hello」，渲染成功（`iframe sandbox="allow-scripts"`）
```

也就是说：**"AI 写组件"这条路现在能写 HTML 卡片**，而卡片仍然被沙箱关着。

## 令牌硬化之后的防线（D-125）

| 层级 | 拦住什么 |
|---|---|
| 不透明源（no `allow-same-origin`） | 读主文档 / cookie / localStorage / indexedDB |
| CSP `default-src 'none'` | 网络请求、IPC 的 fetch |
| CSP 无 `unsafe-eval` | `eval` / `new Function` |
| **会话令牌（D-125）** | 就算 IPC 能通，也没有令牌 → 全部命令拒绝 |
| 数据单向推送 | 它只能收这张卡声明的 data，问不了别的 |