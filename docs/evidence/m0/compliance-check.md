# 机械合规检查（M0 收尾自查）

> 规格里有几条硬约束**不能靠自觉**：视觉值必须 token 化（§18.3 V-1）、凭据不得进仓库
> （AGENTS.md §2.3）、文案不得自称开源项目（D-7）、旧目录不引用（T-5）。
> 这份记录是 2026-10-13 用命令实际扫出来的结果，不是"我看过了"。

---

## 1. 视觉值 token 化（§18.3 V-1）——**已变成会失败的测试**

新增 `app/test/style_token_test.dart`：扫描 `lib/ui` 与 `lib/platform`，命中下列任一即测试失败——
写死的 `Color(0x…)` / `Colors.…` / `fontSize: 数字` / `BorderRadius.circular(数字)` /
`EdgeInsets(…数字…)` / `SizedBox(width|height: 数字)` / `width:|height: 数字` /
`size: 数字` / `maxWidth < 数字`（断点）/ `Duration(…数字…)`（仅 `lib/ui`，V-5）。

**第一次运行抓出 7 处真实违规**，已全部改成 token：

| 位置 | 原来 | 现在 |
|---|---|---|
| `task_list.dart` 领域色条 | `width: 3, height: 20` | `AppLayout.areaBarWidth / areaBarHeight` |
| `time_grid.dart` 现在线 | `height: 2` | `TimeGridMetrics.nowLineHeight` |
| `time_grid.dart` 时间块左侧色条 | `width: 3` | `AppLayout.accentBarWidth` |
| `time_grid.dart` 时间块最小高度 | `clamp(18.0, …)` | `clamp(TimeGridMetrics.minEntryHeight, …)` |
| `time_grid.dart` 小时分隔线兜底色 | `theme.dividerTheme.color ?? Colors.grey` | `theme.colorScheme.outlineVariant`（**不再用 Material 内置色**） |
| `today_view.dart` 面板分隔线 | `VerticalDivider(width: 1)` | `AppLayout.hairlineWidth` |
| `today_view.dart` / `sync_settings_dialog.dart` 对话框宽度 | `380` / `520` | `AppLayout.formDialogWidth` / `settingsDialogWidth` |
| `today_view.dart` 响应式断点 | `constraints.maxWidth < 900` | `AppBreakpoints.twoPaneMinWidth` |
| `today_view.dart` 窄窗高度比例 | `* 0.5` | `AppLayout.narrowGridHeightRatio` |

`flutter analyze` 干净，`flutter test test/style_token_test.dart` **2 条全过**。

> 顺带修正了规则本身：`Duration(seconds: 5)` 的检查限定在 `lib/ui`——`lib/platform`
> 里的秒数是诊断超时，不是动效时长，按 V-5 报它属于误报。

## 2. 凭据不得进仓库（AGENTS.md §2.3）

`git ls-files` 后逐文件扫 `AKIA[0-9A-Z]{16}` / `-----BEGIN … PRIVATE KEY` / `secretAccessKey = '…'`：

| 命中 | 判定 |
|---|---|
| `lib/data/sync/secret_store.dart:23` | **误报**：是常量名 `'sync.secretAccessKey'`（键名，不是密钥） |
| `test/data/sigv4_test.dart:18` | **AWS 官方测试套件的示例密钥**（`wJalrXUtnFEMI/…EXAMPLEKEY`，公开文档里的值）。必须保留，否则无法复现官方向量 |
| `test/data/sync_config_test.dart:18` | 测试用假值 `SK-SAMPLE-SECRET` |

跟踪文件里**没有** `.env` / `.pfx` / `.cer` / `.msix` / `.key`。`.` + `.env.example` 是唯一带
`.env` 字样的文件，且只有占位符。

**结论：没有真实凭据进入仓库。** 真实 AK/SK 只在本机安全存储（Windows DPAPI）。

## 3. 文案不得自称开源项目（D-7）

扫 `开源项目|开源产品|对标滴答`（排除规格本身）：命中的全是**禁令或历史说明**——
`AGENTS.md`（"不是开源日程产品"、D-7 的禁令）、`CONTEXT.md`（反面词汇表）、
`README.md`（"不是对标滴答清单的开源产品"）、`open-questions.md`（OQ-12 记录 D-7 要求）。
**没有一处把本项目说成开源项目。**

## 4. 旧目录不引用（T-5）

扫 `whentodo|TodayToDo|HuoHanDu\WhenTODO|Code\ToDo`（排除规格与项目入口文档）：
唯一命中是 **`docs/design/README.md:10`** —— 那是**设计参考资料自己的来源说明**
（记录 `DESIGN-apple.md` 是从哪复制来的、与另一份文件哈希相同）。

- 这不是我写的，也是**文档快照的溯源信息**，不是对旧项目代码的引用；
- 我**没有修改**它（那份 README 属于参考资料，改动它会污染溯源记录）；
- 记在这里供你判断：若你认为连这条也该去掉，我改。

## 5. 仓库状态

| 项 | 值 |
|---|---|
| 跟踪文件数 | 119 |
| 提交数 | 7 |
| 工作区 | clean |
| 远端 | **无**（D-7：先私有；你说次日建 GitHub 私有仓库） |
