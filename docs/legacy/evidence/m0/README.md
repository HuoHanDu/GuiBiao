# M0 证据归档

> **规则（AGENTS.md §4）**：不许声称完成而没有证据。本目录放**真实跑过的命令与输出**、截图、行数比对。
> 每条结论都指到具体文件与行，或指到本目录里的一份输出。

**环境（2026-10-13 实测）**

| 项 | 实测值 |
|---|---|
| Flutter | `3.47.2 • channel stable`（Framework revision d3b14c8769，2026-08-26） |
| Dart | `3.13.2 (stable)` |
| Visual Studio | `Community 2022 17.14.12`，`flutter doctor` 的 Windows 项为 ✅ |
| Docker | `29.4.0` / `compose v5.1.1`（**守护进程当时未运行**，M0-7/M0-8 需要先启动 Docker Desktop） |
| git | `2.56.0.windows.2`；仓库由本次 `git init` 建立（**尚无远端**，用户次日建私有仓库） |
| 网络 | `pub.dev` 直连可用；`github.com` **直连超时**，经 Clash `127.0.0.1:7897` 可用 |
| 时区 | `China Standard Time`（+08:00） |

---

## M0-1 仓库地基 + 可构建的 Windows 壳

| 检查 | 命令 | 实测结果 |
|---|---|---|
| 依赖解析 | `flutter pub get` | `Changed 94 dependencies!`，**exit 0** |
| 静态检查 | `flutter analyze` | `No issues found!`，**exit 0** |
| Release 构建 | `flutter build windows --release` | `√ Built build\windows\x64\runner\Release\guibiao.exe`，**exit 0** |
| 产物存在 | `Test-Path` | `True`，`guibiao.exe` = **91648 字节** |
| 进程与窗口标题 | 启动 exe 后 `Get-Process` | `PID=7464 ProcessName=guibiao MainWindowTitle=[圭表]` |
| 截图 | — | [m0-1-shell-window.png](m0-1-shell-window.png) |

**构建曾经失败两次，原因与修复记录在 [ADR-0004](../../adr/0004-构建前置条件与C++源码编码.md)**：
① `sqlite3` 的 hook 从 GitHub Releases 下 DLL 被网络挡住 → 设 `HTTPS_PROXY` 后成功，
DLL 落地 `.dart_tool/hooks_runner/shared/sqlite3/build/download-2bf39f2a/sqlite3.dll` = **1709056 字节**
（与代理 HEAD 的 `Content-Length` 一致）；
② 我在 `main.cpp` 里写的中文注释触发 `C4819` 且被 `/WX` 判为错误 → C++ 源码改纯 ASCII，
中文用 UCN 转义。

---

## M0-2 分层骨架 + domain 纯逻辑

| 检查 | 命令 | 实测结果 |
|---|---|---|
| 分层纪律由测试执行 | `flutter test test/architecture_test.dart` | 通过。`lib/domain/**.dart` 出现 `package:flutter`/`package:drift`/`package:win32` 等 import 即失败 |

领域层文件（全部纯 Dart，只依赖 `dart:core`）：
`lib/domain/entities.dart`、`day_boundary.dart`、`calendar_entry.dart`、`repositories.dart`、
`today_board.dart`、`clock.dart`。

---

## M0-3 drift schema + 迁移机制

| 检查 | 命令 | 实测结果 |
|---|---|---|
| 代码生成 | `dart run build_runner build` | `wrote 54 outputs`，**exit 0**（注意：新版 build_runner 已移除 `--delete-conflicting-outputs`，传了会被忽略并提示） |
| 结构快照 | `dart run drift_dev schema dump lib/data/db/database.dart drift_schemas/` | `Wrote to drift_schemas/drift_schema_v1.json`（18560 字节） |
| 迁移测试基座 | `dart run drift_dev schema generate drift_schemas/ test/generated_migrations/` | `Wrote 2 files`（`schema.dart` / `schema_v1.dart`） |
| 迁移校验 | `flutter test test/data/migration_test.dart` | 通过：v1 快照与当前 schema 一致；`schemaVersion` 必须存在于快照列表中 |

**时间列存整数微秒**（`*_us`）——这条决策来自一次实测失败，见
[ADR-0003](../../adr/0003-时间列存整数微秒.md)：drift 的文本时间非定宽，
`ORDER BY` 把"整秒"排到了"带微秒"之后。现在有两条测试锁住它
（`test/data/schema_test.dart`：`typeof(due_at_us) == 'integer'`，以及三条混合精度的排序断言）。

---

## M0-4 任务 / 日程 CRUD 与领域语义

| 检查 | 命令 | 实测结果 |
|---|---|---|
| 全量测试 | `flutter test` | **`+54: All tests passed!`，exit 0** |
| 静态检查 | `flutter analyze` | `No issues found!`，exit 0 |

测试分布（共 54 条）：

| 文件 | 覆盖的关键断言 |
|---|---|
| `test/architecture_test.dart` | domain 不依赖 Flutter/drift/平台 API；ui 不碰 drift/dart:io |
| `test/domain/day_boundary_test.dart` | 北京凌晨 1 点属于当天（不被 UTC 00:00 切到昨天）；半开区间边界；跨月/跨年 |
| `test/domain/calendar_entry_test.dart` | 任务投影**没有时间块**（不上网格）；日程锚点为开始时间 |
| `test/domain/today_board_test.dart` | **逾期条目绝不自动进今日计划**；未归类 → 收集箱；墓碑不出现；跨天块出现在两天 |
| `test/data/schema_test.dart` | 五张表；`*_us` 整数微秒；排序 == 时间序；更新时间严格单调；索引存在；默认领域种入 |
| `test/data/migration_test.dart` | v1 快照 ↔ 当前 schema 一致；升版本未 dump 快照会失败 |
| `test/data/area_repository_test.dart` | **D-2⑤：删领域 → 条目回"未归类"，不级联删除** |
| `test/data/task_repository_test.dart` | `area_id` 可空（收集箱）；空标题/非正预估被拒；墓碑仍在库里；勾选/取消 |
| `test/data/event_repository_test.dart` | 跨天块两天都能查回；时间序校验；软删除留墓碑 |

> 尚未完成：M0-6 托盘常驻、MSIX 打包与通知冒烟、M0-7 对象存储同步、M0-8 deploy/ compose。
> 这些做完后各自的证据会追加到本目录。

---

## M0-5「今天」视图（时间网格 + 待办列表 两栏）

| 检查 | 命令 | 实测结果 |
|---|---|---|
| 静态检查 | `flutter analyze` | `No issues found!`，exit 0 |
| 全量测试 | `flutter test` | **`+67: All tests passed!`**，exit 0（耗时 2 秒；此前 2 条测试各卡 30 秒超时，原因见下） |
| Release 构建 | `flutter build windows --release` | `√ Built ...\guibiao.exe`，exit 0 |
| 真机运行 | 启动 exe | `PID=37724 ProcessName=guibiao MainWindowTitle=[圭表]` |
| 数据库落盘 | 查 `%APPDATA%` | `C:\Users\HuoHanDu\AppData\Roaming\cn.guibiao\guibiao\guibiao.sqlite`，**65536 字节**（首次运行真的建库了） |
| 界面截图 | — | [m0-5-today-view.png](m0-5-today-view.png)（深色跟随系统、左右两栏、网格从 06:00 起、空状态有行动指引、输入框已聚焦） |

新增测试（`test/`）：

| 文件 | 覆盖的关键断言 |
|---|---|
| `domain/timeline_layout_test.dart` | 重叠日程并排不互相遮盖；复用空出的列；任务不上网格；跨天块裁剪到 `[0,1440]` |
| `domain/today_feed_test.dart` | 三条流合成一份看板；新增任务后同一订阅收到更新 |
| `ui/today_view_test.dart` | 宽窗两栏 / 窄窗退化为单栏（V-7）；回车记一件事进收集箱；空标题不建条目；勾选完成写回仓储；新建日程的错误态可见且不能被保存 |

### 本轮踩到并修掉的两个问题（都写在代码注释里当路标）

1. **假仓储的 watch 流用 `async*` + `await for` 写，取消订阅会卡死**：生成器挂在 `await for` 上时
   `subscription.cancel()` 不会被打断，`cancel()` 的 Future 永不完成 → 测试**静默卡到 30 秒超时**。
   已改为 StreamController 转发（`test/support/fake_repositories.dart` 顶部有说明）。
   用探针定位：先断言"100ms 内必须推出看板"（通过），再断言"取消订阅不卡"（失败）——一次把范围缩到脚手架。
2. **截图里窗口左缘有个 5×35px 的橙色小条，我一度以为是 UI 缺陷**。用像素取样量出它的几何
   （x=16..20, y=124..158, `#B16147`），再把窗口挪到别处重截：**它不跟着窗口走**，
   因此**不是应用画的**，是屏幕捕获带进来的东西（鼠标指针/窗口阴影一类）。结论记在这里，
   避免以后有人重新查一遍。

### 关窗行为的实测结论（影响 M0-6，详见 ADR-0005）

按"引擎会问 Dart"的假设加了临时探针（`didRequestAppExit` 返回 `cancel`），debug 运行后
向主窗口 `PostMessage(WM_CLOSE)`：**进程直接退出，日志里没有任何探针输出**。
⇒ Windows 上引擎不会为 `WM_CLOSE` 询问 Dart，**"关窗不退出"必须拦在原生层**。
探针已删除，源码回到干净状态。

---

## M0 第 2 项：MSIX 打包（打包完成；**安装卡在一个需要你操作的管理员步骤**）

| 检查 | 命令 | 实测结果 |
|---|---|---|
| 打包 | `dart run msix:create --install-certificate false` | `msix created: build\windows\x64\runner\Release\guibiao.msix`，exit 0 |
| 产物大小 | — | **14,148,813 字节**（约 13.5 MB） |
| 签名者 | 从签名导出证书 | `CN=Msix Testing, O=Msix Testing Corporation, S=Some-State, C=US`（包自带的测试证书） |
| 证书信任 | `Import-Certificate` | 已导入 `Cert:\CurrentUser\TrustedPeople` |
| **安装** | `Add-AppxPackage` | ❌ `0x80073CF0 / 0x800B0109`：**签名的根证书必须是受信任的证书** |

**为什么装不上（实测出的权限边界，不是猜）**：

| 尝试 | 结果 |
|---|---|
| 当前会话是否管理员 | **False** |
| `Import-Certificate → Cert:\LocalMachine\TrustedPeople` | `拒绝访问 (0x80070005)`——需要管理员 |
| `Import-Certificate → Cert:\CurrentUser\Root` | `此操作中不允许使用 UI`——需要交互确认 |

⇒ MSIX 侧载安装需要**一次管理员操作或一次 UI 确认**，我在这个会话里做不到。

**需要你执行的一步（任选其一）**：

```powershell
# 方式 A：以管理员身份开 PowerShell，把测试证书装进机器信任区后再安装
Import-Certificate -FilePath "$env:TEMP\guibiao-dev-cert.cer" -CertStoreLocation Cert:\LocalMachine\TrustedPeople
Add-AppxPackage -Path "D:\Code\GuiBiao\app\build\windows\x64\runner\Release\guibiao.msix"

# 方式 B：直接双击 guibiao.msix，在弹出的"是否信任此应用"里点安装
```

**已写进包的配置**（`app/pubspec.yaml` 的 `msix_config`）：显示名「圭表」、身份 `cn.guibiao.GuiBiao`、
图标 `assets/icon/app_icon.png`（512×512，M0 占位图，M2 做正式设计时替换）、
**`capabilities: internetClient`**（⚠️ 少了这条，安装版同步会因为 MSIX 默认无出网权限而失败）。

---

## M0 第 8 项：deploy/ 同步管道

| 检查 | 命令 | 实测结果 |
|---|---|---|
| compose 校验 | `docker compose config -q` | **exit 0**（不需要守护进程） |
| 端口绑定 | `docker compose config` | 解析出 `host_ip: 127.0.0.1`、`published: 9000/9001` —— 只绑回环 |
| 初始化 | 同上 | 建桶 + 建**单桶读写**专用账号（root 账号不给客户端） |
| ⚠️ 未验证 | `docker compose up -d` | **守护进程未运行**（`docker info` 失败，Docker Desktop 没启动）→ 需你启动后我才能验证同步端到端 |

产物：`deploy/docker-compose.yml`、`.env.example`、`proxy/nginx-guibiao.conf`、
`proxy/Caddyfile.snippet`、`README.md`。两个反代片段里的 `Host` 保留
（`proxy_set_header Host $http_host` / `header_up Host {host}`）是**必须**的：
SigV4 签名包含 Host，改写它会让 S3 返回 `403 SignatureDoesNotMatch`。

### 规格 §7.2 那条坑，插件自己怎么写的（原文引用）

`flutter_local_notifications` 22.3.2 的 README：

> Windows only allows apps with package identity to retrieve previously shown notifications.
> This means that on an app that was not packaged as an MSIX installer, `cancel` does nothing
> and `getActiveNotifications` will return an empty list.

⇒ 通知冒烟的验证要等 MSIX 装好之后做；**代码可以现在写，但在装上之前无法验证**。

---

## M0 第 7 项：对象存储同步（**代码部分完成**，端到端待 Docker）

| 检查 | 命令 | 实测结果 |
|---|---|---|
| 静态检查 | `flutter analyze` | `No issues found!`，exit 0 |
| 全量测试 | `flutter test` | **`+91: All tests passed!`**，exit 0 |
| ⚠️ 端到端 | `docker compose up -d` + 真机上传/下载 | **未做**：Docker 守护进程没跑（需你启动 Docker Desktop） |

新增代码（`app/lib/data/sync/`）：

| 文件 | 职责 |
|---|---|
| `sigv4.dart` | AWS SigV4 签名（规范化请求 / 派生密钥 / 端点签名），纯 Dart |
| `object_store.dart` | 哑管道抽象：`head` / `download` / `upload(ifMatch)`；冲突是**结果**不是异常 |
| `s3_object_store.dart` | S3/MinIO 客户端（HEAD/GET/PUT），拒绝非本机的明文 HTTP（AK/SK 不能明文上路） |
| `snapshot.dart` | 数据包信封：按列原样序列化整库；两个版本号各自演进；**恢复 = 物理替换**（全项目唯一物理删除处） |
| `sync_service.dart` | 同步编排：条件写上传、HEADS 比对、下载恢复、**双向都不静默覆盖** |

### 正确性依据不是我编的：SigV4 用 AWS 官方测试套件验证

测试向量取自 `github.com/awslabs/aws-c-auth/tests/aws-signing-test-suite/v4`
（用 GitHub contents API 取回，raw 路径 404）。三个用例的**期望签名是官方文件原值**：

| 用例 | 官方期望签名 | 实测 |
|---|---|---|
| `get-vanilla` | `5fa00fa31553b73ebf1942676e86291e8372ff2a2260956d9b8aae1d763fbf31` | ✅ 一致 |
| `get-unreserved`（URI 编码规则） | `07ef7494c76fa4850883e2b006601f940f8a34d404d0cfa977f52a65bbf5f24f` | ✅ 一致 |
| `get-vanilla-query-order-key-case`（查询串排序） | `b97d918cfa904a5beff61c982a1b6f458b799221646efd99d3219ec94cdf2500` | ✅ 一致 |

另外逐字比对了 `get-vanilla` 的 CanonicalRequest 文本与官方 `header-canonical-request.txt`，
并断言空 body 的 SHA256 等于官方恒定值 `e3b0c442…b7852b855`。

### 同步测试锁住的关键性质（`test/data/sync_service_test.dart`）

| 性质 | 断言 |
|---|---|
| 首次上传不带 `If-Match` | `seenIfMatch.single == null`（远端还没有对象，带条件写会被拒） |
| **不静默覆盖（远端被别的设备改过）** | 判为 `diverged`，**远端字节与 ETag 原封不动** |
| **不静默覆盖（条件写被服务端拒）** | 判为 `diverged`，远端字节不变，且**本地脏标记保留**（否则改动会被悄悄丢掉） |
| **换一台电脑恢复**（M0 验收门核心） | 空库下载后，任务/日程/领域的行数与字段逐个一致；**UTC 微秒原样回来**；`areaId` 的"未归类"也保持 |
| 恢复是"替换" | 本地多出来的行被清掉（恢复语义，不是用户删除） |
| 版本一致时不下载 | `pullIfRemoteChanged` → `upToDate` 且 `downloadCalls` 不变 |
| 本地脏 + 远端变 | `diverged`，**本地数据一行不动**（M0 不做自动合并，ADR-0002 已记 M1 必做） |
| 网络/鉴权失败 | 变成 `failed` 结果，不抛异常打断界面 |

**还差的两件事**：① 同步设置界面（填端点/桶/AK/SK 存本机安全存储）与上传/下载按钮——
验收门要求"输入凭据后全部数据能回来"，所以这一步是必需的；② 对真 MinIO 的端到端验证（等 Docker）。

---

## M0 第 7 项（续）：同步设置界面

| 检查 | 命令 | 实测结果 |
|---|---|---|
| 静态检查 | `flutter analyze` | `No issues found!`，exit 0 |
| 全量测试 | `flutter test` | **`+111: All tests passed!`**，exit 0 |
| Release 构建 | `flutter build windows --release`（删 `build\windows` 后强制重编） | exit 0，真机界面已出现同步入口 |
| 截图 | — | [m0-7-sync-entry.png](m0-7-sync-entry.png)（应用栏右侧：云图标「同步设置」＋「新建日程」） |

新增代码：

| 文件 | 职责 |
|---|---|
| `data/sync/secret_store.dart` | 凭据存储接口 + Windows DPAPI 实现（`flutter_secure_storage`） |
| `data/sync/settings_store.dart` | `settings` 表键值存取（**只放非敏感值**：端点/桶/对象键/区域） |
| `data/sync/sync_config.dart` | 配置模型 + "端点必须 HTTPS（本机回环除外）"校验 + 保存/读取 |
| `data/sync/sync_coordinator.dart` | 界面能用的三个动作：上传 / 拉取 / 从远端恢复（配置不全时给人话，不发请求） |
| `ui/settings/sync_settings_dialog.dart` | 设置界面：字段校验、上传/拉取/恢复按钮、"恢复"二次确认 |

关键测试断言（`test/data/sync_config_test.dart`、`test/data/sync_coordinator_test.dart`、
`test/ui/sync_settings_dialog_test.dart`）：

| 断言 | 意义 |
|---|---|
| 保存后把 `settings` 表整表 dump 出来，**不含 AK/SK** | 凭据只在安全存储里（AGENTS.md §2.3 的铁律，用测试兜住） |
| 端点写 `http://` 非本机 → 界面当场报错且 `uploadCalls == 0` | AK/SK 不能明文上路；校验不过不发请求 |
| 配置不全时返回 `failed` + "缺 Access Key" | 而不是笼统报错或抛异常 |
| `describeState()` 的 dump 不含凭据 | 这个值会被显示/记录，必须干净 |
| "从远端恢复"弹二次确认，取消后 `downloadCalls == 0` | 恢复会替换本地全部数据，必须防手滑 |
| 从界面填凭据并保存 → 库里是端点、安全存储里是 AK/SK | 验收门"输入凭据"这条路真的通 |

### ⚠️ 一条验证纪律的教训：release 产物可能是陈旧的

排查"同步入口在真机上不显示"时，我一度以为是自己代码写错了。实际链路是：

1. Release 构建 → 截图 → **没图标**；
2. 查二进制：`findstr` 在 `data/app.so` 里**能命中** `open-sync-settings`（代码确实编进去了）；
3. 用 `debugPrint` 探针跑 debug：`sync == null ? false`，且应用栏像素里**有**图标（x=1417..1427）；
4. 结论：**release 的 AOT 快照是陈旧的**——中间插了一次 `flutter run`（debug 构建），
   之后 `flutter build windows --release` 静默复用了旧快照，**不报错**；
5. 修法：删掉 `build\windows` 强制重编 → 图标出现，像素区间与 debug 一致。

⇒ **以后凡是"按截图/按产物下结论"的验证，先确认产物是新的。** 证据不足时用像素/二进制这类
客观观测，别用肉眼看图猜；也别把"构建成功"当成"代码进去了"。这条已写进 `app/README.md`。

---

## 通知自检（M0 一次性验证工具）：**未打包时通知根本没送达**

工具：`app/lib/platform/notification_self_check.dart`。触发方式两种——
① 启动参数 `--notification-self-check`；② 在应用数据目录放一个 `run-notification-selfcheck`
标记文件，下次启动自动运行并删除它（MSIX 装好后从开始菜单启动用这条）。
结果写在 `%APPDATA%\cn.guibiao\guibiao\notification-selfcheck.log`（打包应用没有控制台，
日志文件是唯一可靠观测面）。

**未打包 exe 的实测结果**：

```
① 排程前 待发列表 = 0 条
③ 排程后 待发列表 = 1 条 ids=[4242]      ← 插件本地簿记是工作的
④ cancel 后 待发列表 = 0 条 ids=[]        ← 本地簿记层面 cancel 也"生效"
⑥ 又排了一条不取消的通知（5 秒后应弹出）
⑦ 等 8 秒后，能读到的"已显示通知" = 0 条   ← 能力层面：读不到
结论：⚠️ 不确定 —— 需外部观测
```

**外部观测（决定性）**：在定时通知应当弹出的时刻连拍两帧屏幕右下角
（t=7s / t=10s），**两帧的 sha256 完全相同**——屏幕没有任何变化，
**没有通知横幅出现**。留档：[m0-7-notification-unpackaged-no-toast.png](m0-7-notification-unpackaged-no-toast.png)。

**结论（比我预期的更细）**：

| 层面 | 未打包时 |
|---|---|
| 插件的本地簿记（`pendingNotificationRequests` / `cancel` 改本地列表） | ✅ 工作 |
| 通知**真的送达**（屏幕上弹出） | ❌ 没有 |
| 读取已显示的通知（`getActiveNotifications`） | ❌ 返回空 |

⇒ 规格 §7.2「不做 MSIX 会出问题」的**结论成立**，但**失败点比 README 的措辞更靠前**：
不是"cancel 悄悄失效"，而是**通知压根不会送达**。这比安静地取消失败更严重，也更值得在 M0 就堵住。

**待你装好 MSIX 后**，用同一工具再跑一次即可对比 —— 预期变为
`【能力层面】能读到已显示的通知 = true`，且右下角真的弹出通知。
我这边**不会**把"未打包的表现"当成"MSIX 已生效"的证据。

---

## M0-6 托盘常驻：关窗不退出（实测通过）

| 检查 | 命令/方法 | 实测结果 |
|---|---|---|
| 静态检查 | `flutter analyze` | `No issues found!`，exit 0 |
| Release 构建 | `flutter build windows --release` | exit 0（**注意**：带 `HTTP_PROXY` 时 `pub get` 握手失败，见下方教训） |
| **关窗不退出** | 启动 exe → `PostMessage(WM_CLOSE)` → 查进程与窗口 | `启动后 PID=43736 可见=True` → `WM_CLOSE 后 进程存活 PID=43736 可见=False` |
| 截图 | — | [m0-6-after-close-hidden.png](m0-6-after-close-hidden.png)（关窗后屏幕上不再有圭表窗口，进程仍在） |

**这个结果同时证明了托盘初始化成功**：`close_to_tray_` 只可能被 Dart 的 `setCloseToTray(true)`
置真，而它只在托盘图标 + 菜单 + 监听都建好之后才调用。否则按模板默认行为，点 X 会直接退出进程。

实现与取舍记在 [ADR-0006](../../adr/0006-托盘常驻的实现选择.md)：先做**零新依赖**的
runner C++ 方案，但把它藏在 `WindowControl` 抽象之后——你若选 `window_manager`，
只需替换该接口的实现，其余代码不动。

**尚未验证（需要人眼/人手）**：托盘图标是否真的出现在通知区域（Windows 可能折叠它）；
点托盘菜单「打开圭表」/「退出」是否按预期工作。这两项我做不了，留给你验收时顺手看一眼。

### 又一条构建教训：带代理时 `pub get` 会握手失败

`flutter build windows --release` 在设了 `HTTP_PROXY`/`HTTPS_PROXY` 的环境下报
`Connection terminated during handshake` → `Failed to update packages`，**exit 69**。
而 SQLite 的 hooks 缓存已经在 `.dart_tool` 里时**根本不需要代理**。
⇒ 只在**首次构建**（要下 SQLite DLL）时才设代理，之后去掉；或先单独 `flutter pub get` 再构建。
去掉代理后同一条命令 exit 0。

---

## M0 收尾：文件库持久化（P0-1 的"重新打开数据还在"）

| 检查 | 命令 | 实测结果 |
|---|---|---|
| 静态检查 | `flutter analyze` | `No issues found!`，exit 0 |
| 全量测试 | `flutter test` | **`+115: All tests passed!`**，exit 0 |
| 视觉值 token 化 | `flutter test test/style_token_test.dart` | 2 条通过（首次运行抓出 7 处真实违规，已修） |

新增 `app/test/data/persistence_test.dart`（**这条路径以前没测过**：其它仓储测试用的是内存库，
真机跑的是落盘文件库）：

| 断言 | 意义 |
|---|---|
| 写入任务/日程 → `db.close()` → **对同一个 sqlite 文件重新打开** → 数据都在 | 等价于"关掉应用再打开，数据还在" |
| 默认领域只在**首次建库**时种一次，重开不翻倍 | 避免每次启动都塞一遍种子 |
| 软删除也落盘：重启后被删条目不可见，但 `tasks` 表里那行还在（墓碑） | §11.2 的墓碑语义在文件库上同样成立 |

新增 `app/tool/dump_db.dart`（**只读**诊断工具，验收"换机恢复"时用它对比恢复前后行数）：

```powershell
dart run tool/dump_db.dart          # 默认读 %APPDATA%\cn.guibiao\guibiao\guibiao.sqlite
```

实测输出（打字前）：`areas: 共 6 行`、`tasks: 共 0 行`，并列出 6 个默认领域名。

### 两件如实记录的事

1. **我试过用键盘注入在真机界面里记一件事，没成功**：`WScript.Shell.AppActivate` 返回 True，
   但 `SendKeys` 的按键没有进到 Flutter 的输入框（事后查库 `tasks` 仍是 0 行）。
   我没有在这条路上继续耗（那会变成跟测试工具较劲），改为用**文件库持久化测试**做判据——
   它可重复、可回归，比一次性的界面注入更可靠。界面层"回车记一件事"另由
   `test/ui/today_view_test.dart` 的组件测试覆盖。
2. **`flutter test` 报过 `Failed to delete build\native_assets\windows\sqlite3.dll`（exit 1）**：
   根因是上一轮留下了 **4 个 `flutter_tester` 进程**握着这个 DLL。
   杀掉残留进程后即恢复。⇒ 以后看到"删不掉 native_assets 里的 dll"，先查残留的
   `flutter_tester` / `guibiao` 进程，别怀疑代码。

## M0 验收手册

三个门（换机恢复 / 关窗不退出 / 连续 3 天只用它）的做法、判定标准、要留的证据、
以及"已知限制"清单，写在 **[docs/M0-验收手册.md](../../M0-验收手册.md)**。
机械合规自查（密钥扫描、开源措辞、旧目录引用、token 化）见
**[compliance-check.md](compliance-check.md)**。

---

## 同步在**真实 S3 端点**上的验证（本机模拟器）

**为什么必须做这一步**：`test/data/sigv4_test.dart` 只证明了**签名算法**与 AWS 官方向量一致，
没有证明**真实服务端会接受我这个手写客户端发出去的完整请求**（Host 头、path-style、
`x-amz-content-sha256`、`If-Match` 任一处理错都会被拒）。Docker 没起来，于是用
**Python `moto` 的 S3 服务端**顶上——装在一个**临时 venv** 里，不动你的全局 Python：

```powershell
python -m venv $env:TEMP\guibiao-s3test
& "$env:TEMP\guibiao-s3test\Scripts\python.exe" -m pip install "moto[server]"
& "$env:TEMP\guibiao-s3test\Scripts\python.exe" -m moto.server -p 5001 -H 127.0.0.1
```

（实测版本：moto 5.2.4 / boto3 1.43.111 / Python 3.13.9。用完可删掉那个 venv。）

### 1. `tool/s3_smoke.dart`：客户端与端点的线路格式 —— **6/6 通过**

```
端点: http://127.0.0.1:5001  桶: guibiao-smoke  对象: guibiao-blob
✅ 1. HEAD（首次，应为空） —— head=null
✅ 2. PUT 首次上传 —— status=ok etag=ba539282614f62c215a0a87d125983a7
✅ 3. HEAD 拿到 ETag —— etag=ba539282614f62c215a0a87d125983a7 size=35
✅ 4. PUT 带正确 If-Match —— status=ok etag=fc52497f9ef2aa1f35139418d630b63e
✅ 5. PUT 带过期 If-Match → 冲突 —— status=conflict（服务端返回 412/409）
✅ 6. GET 内容一致 —— len=35 etag=fc52497f9ef2aa1f35139418d630b63e
```

⇒ **SigV4 被真实实现接受了**（不只是"算得对"），`If-Match` 条件写在服务端也成立，
被拒的那次没有改动对象。

### 2. `tool/sync_e2e.dart`：**验收门本身的自动化版本** —— **14/14 通过**

它造两台"设备"（两个独立库文件）：A 上传整库 → B 从空库下载 → 逐项比对；
再验证"远端被第三方改过后，本地上传必须停手"。

```
✅ 1. 设备 A 上传整库 —— uploaded 已上传 2283 字节
✅ 2. 远端拿到 ETag —— etag=95ea9d05… size=2283
✅ 3. 与远端一致时二次上传成功 —— uploaded
✅ 4. 设备 B 初始为空库 —— tasks=0
✅ 5. 设备 B 从远端恢复 —— downloaded 已恢复：areas=6，tasks=2，events=1，settings=0
✅ 6. 任务行数一致 —— A=2 B=2
✅ 7. 任务标题与顺序一致 —— B=[没归类的事, 数据库第 3 次作业]
✅ 8. 截止时刻（UTC 微秒）逐字节一致 —— B=[null, 2026-10-21T15:59:00.000Z]
✅ 9. 预估工时与 is_hard 一致 —— B=[null/false, 120/true]
✅ 10. 领域一致 —— A=6 B=6
✅ 11. 日程一致 —— events=1
✅ 12. 远端被第三方改过后，设备 A 上传 → 判为分叉 —— diverged
✅ 13. 远端内容没有被覆盖（ETag 仍是第三方的） —— etag=7646c602789…
✅ 14. 远端字节仍是第三方写的那份 —— len=42（期望 42）
```

**诚实边界**：端点是我本机起的模拟器，不是你的服务器；"新电脑"是第二个库文件，
不是另一台机器。这两条替代不了真机验收，但把**同步链路本身的正确性**从"只有单测"
提升到了"在真实 HTTP + 真实 S3 语义下跑通"。

### 3. 顺带修掉的一个分层问题

`lib/data/db/database.dart` 原来 import 了 `drift_flutter` 与 `path_provider`——于是
**任何纯 Dart 工具一 import 它就会把整个 Flutter 拉进来**，`dart run` 直接编译失败
（正是这次跑 E2E 时撞到的）。

拆出 `lib/data/db/database_open.dart`：只有它依赖 Flutter/平台插件，`GuiBiaoDatabase`
本身恢复纯净（表、迁移、种子都不需要 Flutter）。调用方从 `GuiBiaoDatabase.open()` 改为
`GuiBiaoDatabase(openAppDatabase())`。

⇒ 纯 Dart 诊断工具（`tool/` 下三个）现在都能用 `dart run` 直接跑；平台的接线只剩一处。
改完后 `flutter analyze` 干净、**115 个测试全绿**。

---

## 真实服务器上的部署与验证（tencent，用户提供的机器）

### 服务器自检（**规格附录 B 一直缺的那份结果**）

| 项 | 实测（2026-10-13） |
|---|---|
| 系统 | Ubuntu 22.04 LTS，**x86_64**，2 核 |
| 内存 / 磁盘 | 3.3 GiB（可用 2.3 GiB）/ 59G 根分区，已用 28% |
| 用户与权限 | `ubuntu`，**免密 sudo 可用** |
| Docker | **26.1.3** + Compose **v2.27.1**（加速器：腾讯云内网 + daocloud + 1panel） |
| 已有容器 | openlist、forgejo、vikunja、clash(mihomo)、go-judge、wg-easy、cloudflared |
| **已有对象存储** | **没有** → 按 D-6 装 MinIO（服务端零代码） |
| 反向代理 | **nginx 1.18.0**；`sites-enabled/` 下多个 `*.huohandu.cn` 站点 |
| TLS 证书 | 现有站点用 certbot：`ssl_certificate /etc/letsencrypt/live/<域名>/fullchain.pem` |
| 端口 | 80/443（nginx）、2222（forgejo）、3001（vikunja）、5050（go-judge）、**9000 被 `webhook` 占用** |
| `guibiao.huohandu.cn` | **未解析**（需要加 DNS 记录） |

⇒ 与规格 §13/附录 B 的预期吻合：内存 3.3G 远超哑管道所需；反代是 nginx。
**9000 端口冲突是实测发现的**，所以 compose 默认端口改成 **9010/9011**。

### 部署结果（`deploy/` 的 compose 真跑在服务器上）

`~/guibiao-deploy/`：`.env`（权限 600，凭据在服务器本地用 `openssl rand` 生成，
**从未回显到对话或提交历史**）+ `docker-compose.yml`（与仓库同步）。实测：

```
guibiao-minio       | Up (healthy)   127.0.0.1:9010->9000/tcp, 127.0.0.1:9011->9011/tcp
guibiao-minio-init  | Bucket created successfully `local/guibiao`
                    | Added user `guibiao-app` successfully
```

只绑回环、控制台不经公网、客户端用**单桶专用账号**、且**刻意不给 DeleteObject**
（客户端只整包覆盖写，永不删远端对象——实测"删除被拒"符合预期）。

### 对**真 MinIO** 的验证（经 SSH 隧道 `-L 19000:127.0.0.1:9010`）

| 工具 | 结果 |
|---|---|
| `tool/s3_smoke.dart` | **6/6 通过**，且**连跑两次都通过**（工具已改成每次用唯一对象键，可重复运行） |
| `tool/sync_e2e.dart` | **14/14 通过**：A 上传整库 → B 空库恢复 `areas=6/tasks=2/events=1`，标题顺序 / UTC 微秒 / 预估 / is_hard 逐项一致；第三方改远端后 A 判为 `diverged` 且远端字节原封不动 |

### ⚠️ 用真实基础设施抓到的**两个真 bug**（模拟器不复现）

1. **MinIO 策略里写了非法的 `s3:HeadObject`** → `mc` 报 `unsupported action` →
   策略创建失败 → 专用账号**零权限**（症状：客户端一律 403）。
   HEAD 请求本来由 `s3:GetObject` 覆盖。已修 `deploy/docker-compose.yml`，并在注释里记下原因。
2. **`package:http` 的连接池 + MinIO 在 412 时提前关闭连接** → 下一个请求抛
   `ClientException: Connection closed before full header was received`（冒烟第 6 步 GET 失败）。
   已把 `S3ObjectStore` 改成**每个请求独立连接**（同步一天就几个请求，放弃复用不亏）。

这两个都只有**对真实服务端跑**才暴露——这就是"必须真实验收"这条纪律的价值。

### 还差的一步：HTTPS 端点

客户端最终要填 `https://<子域名>`。现状：`guibiao.huohandu.cn` 没有 DNS 记录，
所以 nginx server 块与 certbot 证书都还建不了。
**需要你**：加一条 `guibiao.huohandu.cn` → `58.87.93.111` 的 A 记录（或指定别的子域名）。
加完我来配 nginx + 申请证书，用 `deploy/proxy/nginx-guibiao.conf`
（**保留原始 Host**，SigV4 签名依赖它），然后用真 HTTPS 再跑一遍同一套工具。

---

## ✅ 真实 HTTPS 端点已就绪并完成全链路验证（2026-10-13）

你加上了 DNS 记录，于是这条链路**真的通了**：

| 环节 | 状态 |
|---|---|
| DNS | `guibiao.huohandu.cn` 已解析到服务器 |
| TLS | **certbot 自动签发 Let's Encrypt 证书并改写 nginx 配置**（`certbot --nginx --redirect`），已配置自动续期 |
| 反向代理 | nginx 1.18 server 块（`deploy/proxy/nginx-guibiao.conf` 的模式），**保留原始 Host** |
| 存储 | MinIO（只绑 `127.0.0.1:9010`，单桶专用账号，无 DeleteObject） |
| **端点** | **`https://guibiao.huohandu.cn`，桶 `guibiao`** |

### 验证结果（全部走真 DNS + 真证书 + nginx + MinIO，无隧道、无 `--resolve`）

| 工具 | 结果 |
|---|---|
| `tool/s3_smoke.dart` | **6/6 通过** |
| `tool/sync_e2e.dart` | **14/14 通过，连跑两次都通过**（A 上传 → B 空库恢复 `areas=6/tasks=2/events=1`，字段逐项一致；分叉不覆盖） |
| 条件写语义（经 nginx，curl 验证） | 正确 `If-Match` → **200**；过期 `If-Match` → **412** |

一键脚本 `deploy/setup-server.sh` 已落地并**在服务器上真跑过**（幂等：重复执行只会重建容器与配置）。

### 本轮又发现的三件事

1. **nginx 1.18 + HTTP/2 下转发的 PUT 会返回 405**（HTTP/1.1 同样请求 → 200）。
   我的客户端片段原先写了 `http2 on;`——那是 **nginx ≥1.25** 的语法，在他们 1.18 上会直接报错；
   已改成兼容写法 `listen 443 ssl http2;`。**我们的 Dart 客户端走 HTTP/1.1，不受 405 影响**
   （上面 6/6、14/14 就是证据）。
2. **curl 直连 `127.0.0.1:9010` 会 403 SignatureDoesNotMatch**（curl 的 `--aws-sigv4` 与 MinIO
   的规范化差异）；而**同一台机器上 Dart 客户端经隧道（Host 含端口）6/6 通过**——
   说明这是 curl 侧的差异，不是产品问题。生产路径走 HTTPS 域名，更是已验证通过。
3. **工具幂等性**：`s3_smoke` 与 `sync_e2e` 现在都用**每次唯一的对象键**。
   原因很实在：`sync_e2e` 第 12 步会故意把远端写成"第三方垃圾包"，而客户端账号
   **刻意没有 DeleteObject 权限**（见 compose），清不掉——固定键时第二次跑必然撞残留
   （第一次实测就撞上了）。

### 顺带确认了一条正确语义

**全新的空库 + 远端已有数据 → 首次上传被判为 `diverged` 并拒绝**，提示"远端已更新"。
这是对的：不该拿一个空库去覆盖远端。正确操作是点「从远端恢复」。
（第一次跑 E2E 时正是被这条挡住，我一度以为是 bug，看清楚后确认是设计。）

---

## 密钥存储（Windows DPAPI）真机自检 + 桶清理

### 为什么必须单独验这一条

单元测试与组件测试用的都是**内存假实现**（`FakeSecretStore`）——
`flutter_secure_storage` 的**真实实现一次都没被跑过**。它要是坏的或插件没注册成功，
症状是"你第一次在同步设置里点保存就报错"，而那正好发生在你配同步的那一刻。

### 自检工具与结果

启动参数 `--selfcheck-secrets`（真机日志写在
`%APPDATA%\cn.guibiao\guibiao\secret-store-selfcheck.log`，同时打印到控制台）：

```
=== 圭表密钥存储自检 2026-10-13T10:40:50 ===
平台: windows
实现: SecureSecretStore（Windows 走 DPAPI，macOS 走 Keychain，Android 走 Keystore）

✅ 1. 写入密钥 —— 已写入（值不回显）
✅ 2. 读回并比对 —— 一致
✅ 3. 删除密钥 —— 已删除
✅ 4. 删除后读回为空 —— 确认为空

结论：✅ 密钥存储可用（写入/读回/删除都对）。同步设置里保存 AK/SK 这条路是通的。
```

⇒ 同步凭据在本机的落盘通路已验证；`deploy` 侧的 AK/SK 与它无关（那在服务器 `.env`）。

### 桶清理

我这几轮验证在桶里留了 13 个测试对象（`guibiao-blob`、`guibiao-smoke-*`、
`guibiao-e2e-*`、`perm-probe.txt`、`proxy-probe.txt`、`setup-probe.txt`）。
客户端账号**刻意没有 DeleteObject 权限**（删不掉），所以用 root 账号在服务器上清空：

```
清理前: 13 个对象
清理后: （空）
```

⇒ 你的真实数据从一个干净的桶开始。

## M0 的两个真机自检（给你自己复跑用）

```powershell
cd D:\Code\GuiBiao\app
.\build\windows\x64\runner\Release\guibiao.exe --notification-selfcheck   # 通知链路
.\build\windows\x64\runner\Release\guibiao.exe --selfcheck-secrets        # 凭据存储（DPAPI）
```

| 工具 | 日志位置 | 未打包时的表现 | 期望（装好 MSIX 后） |
|---|---|---|---|
| 通知自检 | `%APPDATA%\cn.guibiao\guibiao\notification-selfcheck.log` | 通知**根本不送达**、读不到已显示通知 | 能读到已显示通知、右下角真的弹出 |
| 凭据自检 | `%APPDATA%\cn.guibiao\guibiao\secret-store-selfcheck.log` | ✅ 四项全过（DPAPI 与打包无关） | 同样四项全过 |

---

## P2 在有数据下的验证（2026-10-13）

空状态截图看不出问题，所以造了一份**演示数据**在**独立数据库**里看界面：
`app/tool/seed_demo.dart --db=<路径>`（拒绝写入 `%APPDATA%` 真实库），
应用侧加了 `--db=<路径>` 启动参数（`lib/data/db/database_open.dart` 的 `overridePath`）。

演示数据包含：4 个领域、4 周课程（周一/二/三各一门）、锚点当天的重叠日程与跨夜日程、
逾期任务、已完成任务、无截止时刻的收集箱条目、以及散布在本月的截止日。

证据：`m2-demo-day.png` / `m2-demo-threeDay.png` / `m2-demo-week.png` /
`m2-demo-month.png` / `m2-demo-year.png`（1600×900）。

结论（真的看到了什么）：
- 三栏 + 中上下都正常，右侧功能栏在 1600px 窗口下完整显示；
- 月视图格子里直接列事可行，条目多时单行省略（`数据库…`），每天右上角有条目数；
- 周/三日视图的列宽在 1600px 下可用，时间块只显示标题（避免窄列里塞时间）；
- 中下待办跟着选中日联动，逾期分组标红。

### 一个只有截图工具会犯的错（记下来，省得下次再查）

`PrintWindow` 截图时**进程必须先声明 DPI 感知**（`SetProcessDPIAware()`），
否则 `GetWindowRect` 返回的是**虚拟化后的尺寸**（1280×720），而窗口实际是 1600×900——
结果右侧栏被裁在画面之外，看起来像"右侧栏没渲染"。当时先用一个 widget 测试量三栏矩形
（左 45..289 / 中 296..1028 / 右 1035..1280，比例正确）排除了布局问题，才定位到是截图侧的问题。
**先量数据、再改代码**，否则就会去改一个不存在的 bug。
