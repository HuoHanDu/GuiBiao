# 圭表 GuiBiao · Flutter 客户端

本目录是圭表的 Windows 桌面客户端。**需求与设计的唯一事实来源是
[`../docs/00-需求分析与解决方案.md`](../docs/00-需求分析与解决方案.md)**；
编码约束见 [`../AGENTS.md`](../AGENTS.md)；分层约定见
[`../docs/adr/0001-分层约定与CalendarEntry投影.md`](../docs/adr/0001-分层约定与CalendarEntry投影.md)。

---

## 构建与运行

```powershell
cd app
flutter pub get
dart run build_runner build          # 生成 drift 代码（lib/data/db/database.g.dart）
flutter analyze
flutter test
flutter run -d windows               # 开发期运行
flutter build windows --release      # 产物：build\windows\x64\runner\Release\guibiao.exe
dart run msix:create                 # 打包成 MSIX（M0 要求，见下方说明）
```

### ⚠️ 首次构建的两个前置条件

**1. 需要能访问 GitHub Releases 一次。** drift 依赖的 `package:sqlite3` 3.x 会用 Dart build hooks
从 GitHub Releases 下载预编译的 SQLite DLL。本机实测 `github.com` 直连超时，因此首次构建前设代理：

```powershell
$env:HTTP_PROXY='http://127.0.0.1:7897'    # 本机 Clash 端口；按你的环境替换
$env:HTTPS_PROXY='http://127.0.0.1:7897'
flutter build windows --release
```

下载结果会缓存在 `.dart_tool/hooks_runner/shared/sqlite3/build/download-<hash>/sqlite3.dll`
（约 1.7 MB），**之后可以离线构建**。换新机器或删掉 `.dart_tool` 时需要再来一次。

> 代理地址只属于这台机器的网络环境，**不进仓库、不进配置**。
> 若将来需要完全离线构建，可改用 `package:sqlite3` 的 hook 选项
> （`source: system` 用系统的 `winsqlite3.dll`，或 `url_pattern` 指向内网制品库）。
> 详见 [`../docs/adr/0004-构建前置条件与C++源码编码.md`](../docs/adr/0004-构建前置条件与C++源码编码.md)。

**2. `windows/` 下的 C++ 源码保持纯 ASCII。** 模板没有开 `/utf-8`，MSVC 按本地代码页（936）读源码，
中文注释会触发 `warning C4819`，而模板开了 `/WX`，于是**警告变成构建失败**。
中文界面文本用 UCN 转义（`L"\u572D\u8868"` 就是「圭表」）或从 Dart 侧传入。

### 为什么必须打成 MSIX

Windows 上**未以 MSIX 安装时，`flutter_local_notifications` 的 `cancel` 会静默失效、
`getActiveNotifications` 返回空**——表现是"改了时间但旧提醒照旧响"，而且不报错。

---

### ⚠️ 验证纪律：release 产物可能是陈旧的

如果先跑了 `flutter run`（debug 构建），紧接着 `flutter build windows --release`，
**增量构建可能静默复用旧的 AOT 快照**：构建成功、退出码 0，但里面是旧代码。
我就这样差点把"同步入口没渲染"当成代码 bug 查了半天（详见 `docs/evidence/m0/README.md`）。

**凡是按产物/截图下结论之前，先删掉 `build\windows` 重编**（或 `flutter clean`）：

```powershell
Remove-Item -Recurse -Force build\windows     # 比 flutter clean 温柔：不动 .dart_tool 里的 SQLite 缓存
flutter build windows --release
```

判据不要用肉眼看图：`findstr /C:"某个新字符串" build\windows\x64\runner\Release\data\app.so`
能直接确认"代码到底进没进去"。

---

## 代码分层（改代码前先看这条）

| 层 | 目录 | 规则 |
|---|---|---|
| 领域 | `lib/domain/` | **纯 Dart**：不得 import Flutter / drift / 任何平台 API。实体、日历投影、日界算法、分组规则都在这里，可纯单测 |
| 数据 | `lib/data/` | 唯一发生持久化的地方：drift 表、迁移、仓储实现、同步 |
| 界面 | `lib/ui/` | 只展示与发事件；**不得 import drift**；视觉值只能取自 `lib/styles/` |
| 平台 | `lib/platform/` | 托盘、窗口、通知等平台 API 隔离在此 |

`lib/domain/` 的 purity 由 `test/architecture_test.dart` **机械检查**，违反就会测试失败——
这是纪律，不是口号。

时间约定：**库里一律存 UTC 微秒整数**（列名 `*_us`），"一天"按 `Asia/Shanghai` 的本地日切。
转换只允许发生在 `lib/data/db/time_codec.dart`。原因见
[`../docs/adr/0003-时间列存整数微秒.md`](../docs/adr/0003-时间列存整数微秒.md)（drift 的文本时间非定宽，
字典序会把"整秒"排到"带微秒"之后，属于静默错误）。

改表结构的纪律：`schemaVersion` +1 → 在 `database.dart` 的 `onUpgrade` 里逐级补步骤 →
`dart run drift_dev schema dump lib/data/db/database.dart drift_schemas/` 更新快照 →
跑 `flutter test`（迁移测试会对齐快照与当前 schema）。

---

## 视觉

**M0/M1 不做视觉设计**（规格 §18.5）：先用朴素样式把功能跑通，M2 之前再做一次完整设计。
但视觉底线从第一天起生效（规格 §18.3）：**视觉值必须 token 化**，禁止在组件里写死颜色/字号/间距。
