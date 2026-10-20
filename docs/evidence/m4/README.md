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
