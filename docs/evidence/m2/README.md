# M2′ 证据 · 同步（换机恢复）

真机实拍（`tools/capture-window.ps1 -ProcessId …`，DPI 感知）。这是 **M2′ 的验收门**：
"换一台电脑能恢复全部数据"。用的是真服务器（`https://guibiao.huohandu.cn`，桶 `guibiao`）。

## 怎么造出"另一台电脑"

不是玄学，是同一份程序的另一个实例：

```powershell
$env:GB_DB_PATH = "$env:TEMP\gb-newmachine\guibiao.sqlite"   # 空库 = 新机器
$env:WEBVIEW2_USER_DATA_FOLDER = "$env:TEMP\gb-newmachine\webview2"  # 否则第二实例起不来（0x8007139F）
$env:WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS = '--remote-debugging-port=9223'
src-tauri\target\debug\guibiao.exe
```

## 两张图

| 图 | 拍的是什么 | 证明了什么 |
|---|---|---|
| `02-source-machine.png` | **源机器**（我一直在用的那份库）：15 个标签、状态条「组件 10 个 · 同步 已同步」 | 数据先完整传上去了（上传前是「有未上传的改动」） |
| `01-newmachine-restored.png` | **新机器**（空库 ＋ 同一份程序）：恢复后重载界面，**15 个标签、组件 10 个、同步 已同步** | 整库（任务、组件定义、工作台布局）都回来了 —— **换机恢复成立** |

## 过程里的三条硬证据（不是截图，是命令回显）

```
① 上传（App 里点的）
   已上传 11992 字节（远端版本 3e952834dcf8ca8d81fecbcf1c22c0d0）

② 桶里（用 mc 独立核对，不看应用自己的说法）
   guibiao-blob  12 KiB  ETag 3e952834…  Content-Type: application/json; charset=utf-8
   开头：{"format":"guibiao.snapshot","formatVersion":1,"appSchemaVersion":3,
          "deviceId":"device-31204ae0-…","cipher":{"alg":"none"},"tables":{…}}

③ 新机器恢复后，独立读它的库（Python，不经应用）
   迁移账本 [1,2,3] · task 11 行（未删除 7）· component 16 行（未删除 10）
   workspace 1 行 · sync_state 记着远端 ETag
```

## 还拍/记了什么

- 「检查远端」在新机器上是**分叉**（本地"脏"、远端也变了）→ 协议正确地拒绝下载，
  面板会提示"看起来这是新机器，请走「从远端恢复」"。
- 恢复后必须点一次「重载界面」——停靠布局由 dockview 在挂载时读库，替换数据库不会自动重来。

> ⚠️ 本批截图我**没能亲眼看**（模型不支持读图）：结论来自 CDP 读出的 DOM
> （标签清单、状态条文字）＋ 数据库独立核对。图留给你核对视觉。

## 第三张：自动同步（M2′ 收尾）

| 图 | 拍的是什么 | 证明了什么 |
|---|---|---|
| `03-autosync.png` | 状态条的「同步」一格：**已自动上传 11988 字节** | 改动之后**不用手动点**就传上去了；启动时遗留的未上传改动也会自动补传 |

配套的硬证据（命令回显，见学习日志的 M2′ 收尾一节）：

```
启动              → 「远端与本机一致」，local_version 停在 5、没有上传（内容没变就不传）
勾一条待办        → 「有改动，等一下就自动上传」→ 4 秒后「已自动上传 12000 字节」
勾回去 + 重启     → 启动时补传「已自动上传 11988 字节」，local_version 7
远端包（服务器上解析）→ task 11 行、未删除且未完成 2 条、deviceId 对得上
```
