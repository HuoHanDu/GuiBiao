# 岛仔 Daozai 形态清单（供架构分析直接引用）

- 取证对象：`_latest_build/research/xiaotang-daozai`，GitHub `Renly1994/xiaotang-daozai` main @ `080e940`（`--depth 1`）。
- 方法：只读源码与文档，`grep`/`read` 精确到行；**每条结论后标注 `文件:行号`**。
- 约定：`（推断）` 标记的是我从代码结构反推、但代码没有直接写出的结论；**其余均为源码/文档直述**。数字全部来自常量。
- 篇幅说明：本文只回答"它长什么样、怎么动、状态放哪"，不做架构评价（评价在各节的"移植含金量"行）。

**一句话：它不是一个"功能很多的岛"，而是一个 419×140 的固定画布 + 一套可打断的弹簧形变状态机 + 皮肤层事后换色。** 页面是硬编码的 9 个，每页自己用绝对坐标画；"岛"之所以成立，靠的是 Windows 层的窗口区域裁剪、命中区分离、逐像素分层兜底和系统模糊底板，而不是 egui 自带能力。

---

## 1. 空间形态

### 1.1 岛体几何（全部逻辑点）

| 量 | 值 | 出处 |
|---|---|---|
| 展开面板宽 `PW` | 419 | `src/app.rs:23` |
| 展开面板基准高 `PH` | 140 | `src/app.rs:24` |
| 收起药丸宽 `BAR_W` | 163 | `src/app.rs:39` |
| 收起药丸高 `BAR_H` | 30 | `src/app.rs:40` |
| 极简小条宽 `BAR_W_MIN` | 44 | `src/app.rs:45` |
| 极简小条高 `BAR_H_MIN` | 4.5 | `src/app.rs:46` |
| 顶部外翻肩宽 `FLARE` | 17.6 | `src/app.rs:47` |
| 外翻收敛高度 `FLARE_H` | 16 | `src/app.rs:48` |
| 底部圆角 `RAD` | 33 | `src/app.rs:49` |
| 透明画布 `WIN_W × WIN_H` | 640 × 270 | `src/app.rs:50,52` |
| 画布实际分配宽 `CANVAS_W` | 960（= WIN_W + 320） | `src/app.rs:51` |
| 胶囊与屏幕顶边间隙 `PILL_GAP` | 6 | `src/app.rs:54` |

展开高度是**按页变化**的：日历 216、天气 232、AI 额度 176、邮箱详情（`open_uid` 有值时）236，其余 140 —— `src/app.rs:37-38`（`WEATHER_H`/`CALENDAR_H`）与 `src/app.rs:1813-1815`（`expanded_height()`）。

圆角/肩部随展开进度插值，不是固定值：`radius = lerp(12.5, RAD*k, pc)`（`k=(w/PW).clamp(0.3,1.1)`）、`flare = lerp(5.0, FLARE, pc)`、`flare_h = lerp(8.0, FLARE_H, pc)` —— `src/app.rs:2023-2027`。胶囊形态的圆角另算：`(w.min(h)*0.5).min(lerp(thickness*0.5, 26.0, pc))`（`src/app.rs:2026`）。极简细条圆角 `BAR_H_MIN/2`（`src/app.rs:2026`）。

### 1.2 停靠边

三档 `Dock::{Top,Left,Right}`，枚举与 `is_side()` 见 `src/model.rs:164-185`。

- 顶部：水平居中、贴屏幕顶边（有 `gap`）。
- 左/右：贴边、竖直居中，画布 500×600。
  出处 `src/side_dock.rs:15-20`（`SIDE_W=500`、`SIDE_H=600`、`SIDE_BAR_W=36`、`SIDE_HALF_EXTENT=150`）与 `src/side_dock.rs:68-75`（`island_rect()`：Top 用 `win.center().x - w/2`，Left 用 `win.left()+gap`，Right 用 `win.right()-gap-w`，两侧都 `win.center().y - h/2`）。

展开面板在侧边停靠时**内容不变、锚点变**："展开后的页面内容与顶部停靠完全相同（419 × 140 的横向面板），只是锚点换到侧边"——`src/side_dock.rs:3-6`。

### 1.3 刘海 vs 胶囊

两种 `IslandShape`（`src/model.rs:137-162`），与皮肤、停靠边**三者正交**（`Skin` / `IslandShape` / `Dock` 各是独立字段，见 `src/model.rs:199-288`）。

| 差异点 | 刘海 Notch | 胶囊 Pill |
|---|---|---|
| 顶部贴合 | 贴屏幕顶边（gap=0） | 悬浮，距顶边 `PILL_GAP=6`（`src/app.rs:1893-1894`） |
| 轮廓 | 顶部两侧外翻"肩" + 竖直侧边 + 底部大圆角，按行切梯形条填充（可处理凹肩）+ 1px 羽化（`src/shape.rs:1-5,61-90`） | 四角圆润的完整胶囊（`src/model.rs:156-160`；预览里 `rect_filled(body, 15*scale)`，`src/resident_settings.rs:36`） |
| 肩宽 | 展开时 `lerp(5,17.6,pc)`；胶囊恒 0（`src/app.rs:2023`） | 0 |
| 贴边间隙 | 0 | 6（`src/side_dock.rs:62-64` 也按形态给 `gap`） |

文字描述来自模型自带：刘海"贴着屏幕顶边，顶部两侧向外柔和过渡"、胶囊"悬浮在屏幕顶边下方，四角圆润，收起时是完整的胶囊"——`src/model.rs:156-161`。

### 1.4 展开 / 收起的空间关系：哪些元素只在收起态出现

只在**收起态**出现（展开后淡出）：

- 吉祥物（`pet`）：可见条件 `pet_a>0.01 && !open && !minimal_pill`（`src/app.rs:2251`），且 `progress()<0.1` 才推进动画（`src/app.rs:3040`）。
- 岛上单行歌词（`island_lyrics`）：`island_lyrics_active()` 要求 `!self.open`（`src/app.rs:1709-1714`），侧边停靠直接 `return false`（同处首行）；宽度另算 `LYRIC_BAR_W=300`（`src/app.rs:42`）。
- 未读图标栈：`messenger_stack_appear() = 1 - smoothstep(0.04,0.30,progress)`（`src/app.rs:2320`）。
- 通知徽标（notice badge）：贴岛体右侧、宽 44 的弹簧槽（`src/app.rs:1868`，`notice_rect()` 见 `src/app.rs:2483-2487`）。

只在**展开态**出现：

- 未读胶囊：`messenger_appear() = smoothstep(0,1,(progress-0.7)/0.3)`（`src/app.rs:2315-2319`），面板基本展开后才从旁边淡入。
- 内容本体：`reveal = smoothstep(0.50,0.97,p)`（展开中）/ `smoothstep(0.55,0.92,p)`（收起中）——内容**不缩放**，按面板裁剪"揭开"（`src/app.rs:2066-2068`）。
- 翻页箭头与页码豆：`arrow_y` 随页取 68/88，豆子在 `expanded_height()-7.2`（`src/app.rs:3120,3131`）。

侧边停靠的收起态换成**竖向胶囊**，内容是一组类型化的 `SideItem`：`Clock/Weather/Battery/Music/Focus/Quota(i,h)/Bell`（`src/side_dock.rs:22-27`），逐个高度 46/40/20/18/22/22 逻辑点（`src/side_dock.rs:29-33`），总长 `14 + Σheight`，上限 `SIDE_H-24`（`src/side_dock.rs:52-55,58-60`）。侧边不显示吉祥物与岛上歌词（`src/side_dock.rs:6`；`pet_enabled()` 里 `!self.side()`，`src/app.rs:1767`）。

命中区与绘制区**分开**：收起时是"胶囊外扩 4/6 点并一直延伸到屏幕边缘"（侧边，`src/side_dock.rs:82-96`），顶部收起时是 `bw+12 × bh+4`、展开时是 `PW+8 × h+2`（`src/app.rs:2298-2313`）；胶囊形态还会把命中区向上补一个 `PILL_GAP`，"把光标推到屏幕最顶端也要能唤出岛"（`src/app.rs:2292-2296`）。

**对 Web/React 的移植含金量**：高 —— 全部是纯数值表（419×140、三档高度、6pt 间隙、圆角/肩宽插值公式），可以原样抄成 design token 与 CSS 变量；"命中区 ≥ 绘制区"这条对 React 里做 hover 区同样成立。

---

## 2. 时间形态

### 2.1 收起 / 展开的触发条件

状态机只有一个函数：`morph(want, inside, t, dt)`，注释写明"悬停状态机：意图缓冲 → 弹簧展开 → 离开延迟 → 临界阻尼收起；全程可打断"（`src/app.rs:2793-2794`）。`want` 的完整表达式：

```
want = (page_hover && !hover_lock && (compact_notices || notice.is_none() || open))
     || (open && on_notice)
     || (open && t < forced_open_until)
     || drag_hot || volume_dragging
     || (is_editing() && open)
```

出处 `src/app.rs:2000`。逐项含义：

- **触发展开：hover 距离 + 停留时长，不是点击**。`HOVER_INTENT = 0.20` s，极简模式 `MINIMAL_HOVER_INTENT = 0.40` s（`src/app.rs:86-87`）；门槛未到前只做"轻微胀大"反馈 `SWELL = (1.075, 1.13)`、`SWELL_K = (420.0, 0.8)`（`src/app.rs:91,97`，用法 `2823-2830`）。
- **拖文件进岛是例外**：`drag_hot` 时不等缓冲，直接给初速度 `w.vel≥600`、`h.vel≥260`，"30 ms 内就能看到形变"（`src/app.rs:2818-2822`）。
- **点击也能开**：点未读栈 `reveal_unread()` / `show_page()` 会 `open=true; forced_open_until=t+4.0`（`src/app.rs:2476-2482`、`1533`、`2479`）。
- **热键：没有**。`src/native.rs:10` 明确"原版没有可用的 Esc 收起入口，这里也不注册键盘钩子"；Esc 只在岛收到键盘事件时置 `hover_lock`（`src/app.rs:1946-1951`），而主窗口是 `NOACTIVATE`（`src/native.rs:4`），所以日常收不到。
- **没有定时收起**：全文无"展开 N 秒后自动收"的计时器；`forced_open_until` 是**保底不收起**（`open && t<forced_open_until`），不是定时收起。

### 2.2 什么条件下收起

1. 鼠标离开命中区后 `LEAVE_DELAY = 0.12` s（`src/app.rs:89`；判定 `src/app.rs:2831-2845`）。"这段时间内回来不会收"（同处注释）。
2. 前台切到别的程序：`EVENT_SYSTEM_FOREGROUND` → 主线程 `foreground_changed()` → `hover_lock=true`（`src/main.rs:392-397`、`src/app.rs:1656-1660`）。
3. 浏览器/自定义应用遮住岛：`browser_minimal_active` 翻转时强制 `open=false; hover_lock=true`（`src/app.rs:1841-1849`）。
4. 开始拖动位置：`position_drag.is_some()` → 立即收成常驻形态（`src/app.rs:2796-2807`）。

### 2.3 动画参数（数字与曲线）

动效唯一基础件是**带速度的二阶阻尼弹簧**，`x'' = -k(x-target) - c·x'`，`c = 2ζ√k`，半隐式欧拉 + 子步长（`dt` 钳到 0.1，子步 ≤ 1/480 s，"保证在 30–240 Hz 下轨迹一致"）——`src/anim.rs:6-45`。模块注释说明为什么用弹簧："所有形变都用带速度的弹簧驱动：目标随时可改，速度保留，所以展开途中移开、收起途中回来都不会跳变"（`src/anim.rs:3-4`）。

| 用途 | 常量 | 出处 |
|---|---|---|
| 展开宽 | `OPEN_W = (330.0, 0.70)`（k, ζ<1 欠阻尼，末段约 5% 过冲） | `src/app.rs:93` |
| 展开高 | `OPEN_H = (290.0, 0.74)`（"高度略软于宽度，像垂落下来"） | `src/app.rs:94` |
| 收起 | `CLOSE = (620.0, 1.0)`（临界阻尼，"约 0.18 s 干净收回，无回弹"） | `src/app.rs:96` |
| 悬停胀大 | `SWELL_K = (420.0, 0.8)` | `src/app.rs:97` |
| 翻页位移 | `PAGE_SLIDE = 46.0` | `src/app.rs:98` |
| 常驻图标补位 | `Spring::new(0.0, 360.0, 0.76)` | `src/bar_layout.rs:125,129` |

收起时有"防抖卡点"：`if prev_w>=bw && w.pos<bw { snap(bw) }`，只在从外侧越过目标时收住（`src/app.rs:2858-2862`）。

其它节奏（用 egui 自带 `animate_bool_with_time`，单位秒）：播放/暂停 0.22（`src/pages.rs:45`）、番茄环 0.30（`src/pages.rs:273`）、待办勾选 0.28（`src/pages.rs:966`）、歌词滚动 0.30（`src/pages.rs:237`）、音量浮条 0.12（`src/pages.rs:192`）。

### 2.4 打断式"临时展开"

有两种，性质不同：

1. **真的展开岛体**（4 秒保底）：点未读栈、从设置/托盘跳页 → `forced_open_until = t+4.0`（`src/app.rs:1533`、`2479`）。
2. **不展开岛体，只在旁边滑出一块 44 宽的提醒徽标**：通知/健康/邮件提醒到来时 `notice_width.target = 44.0`（`src/app.rs:1868`）；徽标点一下才展开详情卡（`notice_details`，`src/app.rs:2102-2103`、`2123-2135`、2134 处"点外面关闭"）。提醒自身时长：普通 8.0 s、系统类 2.5 s（`src/extras.rs:245-255`），会议 12.0 s（`src/extras.rs:266`）；最多排队 8 条（`src/extras.rs:307-310`）。

另有"常驻提醒"语义：健康提醒（喝水/久坐）用 `health_pending` 落盘，未确认就一直在（`src/extras.rs:240-244`、`src/model.rs:50-63`），并在全屏隐藏时静默保留（`src/extras.rs:290`）。

**对 Web/React 的移植含金量**：高 —— 这套"意图缓冲 200ms + 离开宽限 120ms + 可打断弹簧目标"是网页悬浮层最容易做坏的部分，可以直接翻译成 `pointerenter` 延时器 + rAF 弹簧（Web Animations 做不到"目标中途改变仍保速度"，但同一套状态机 + `requestAnimationFrame` 可以）。低价值的部分是 egui 专用的一帧内 `snap` 卡点。

---

## 3. 信息层级

### 3.1 收起态到底显示什么

顶部停靠的常驻栏是**按槽位排布的 Layout**，槽位索引是常量：`CLOCK=0, BATTERY=1, QUOTA=2, WEATHER=5, MUSIC=6, FOCUS=7, BELL=8, PET=9`（`src/bar_layout.rs:4-15`），槽宽 `WIDTHS = [44,20,27,27,27,38,14,focus_bar::WIDTH,20,32]`（`src/bar_layout.rs:18`），默认顺序 `DEFAULT_ORDER = [BATTERY,PET,CLOCK,WEATHER,QUOTA,MUSIC,FOCUS]`（`src/bar_layout.rs:20`），槽间距 12、左右各留 16（`place()` 与 `cursor=16.0`，`src/bar_layout.rs:48-50`；总宽回算 `cursor-12+16`，同文件 `72`）。

**能显示几个 / 溢出怎么办**：

- 常驻栏最窄 96（`src/bar_layout.rs:74` `width.max(96.0)`）。
- 额度环是唯一"数量可变"的项：超过 3 个时布局数组自动延长，每个额外槽 27 宽（`src/bar_layout.rs:49` `widths.resize(WIDTHS.len()+quotas-3, 27.0)`），多环按 34 间距排（`src/bar_layout.rs:64`）。测试穷举到 8 个额度环且断言互不重叠（`src/bar_layout.rs:224-233`）。
- **总宽有硬顶**：`base_size()` 里 `resident.target.width.min(WIN_W-32.0)`（`src/app.rs:1794`），绘制时再整体缩放 `fit = ((WIN_W-32.0)/width).min(1.0)`（`src/app.rs:2874`）。也即"塞不下就整体缩小"，不是隐藏或滚动。
- 互斥：铃铛出现时音乐槽让位 `music && !bell`（`src/bar_layout.rs:69`）；额度环是否进常驻栏由 `quota_bar_indices()` 决定，`minimal` 或铃铛期间返回空（`src/quota_ui.rs:357-360`）。
- 组件靠近时的避让不是"隐藏"，而是**淡出**：`clearance()` 在额度环与时钟/吉祥物之间做 smoothstep 淡出（`src/bar_layout.rs:104-116`）。

收起态还有三种"整体换形态"：

- 极简细条 44×4.5（`src/app.rs:1791-1792`），并且**点穿**——`click_through` 时鼠标点击交给下面的应用（`src/app.rs:2280`；原生侧 `WS_EX_TRANSPARENT`，`src/native.rs:746-756`）。
- 岛上歌词条：宽 `LYRIC_BAR_W=300`（`src/app.rs:42`）+ 吉祥物/专注占位（`lyric_bar_width()`，`src/app.rs:1770`）。
- 通知徽标态：宽高取 `notice_size()` + 吉祥物占位（`src/app.rs:1782-1784`），尺寸表 `334×44`（普通）、`260×38`（系统 HUD）、`360×136`（会议）、`260×48`（蓝牙）（`src/app.rs:1771-1773`）。

### 3.2 展开态的结构：没有页签，只有"单页 + 左右箭头 + 页码豆"

- 一屏**只有一页**，没有 tab 条、没有图标列、不做页内多栏滚动切换。
- 导航三件套：左右 chevron（`arrow_y` 68 或 88，`src/app.rs:3120-3126`）、底部页码豆（宽度由弹簧驱动，当前页是白色长条，`src/app.rs:3129-3149`）、滚轮翻页。
- 滚轮是**两段式**：先判"光标是否落在某个内部列表里"，列表能滚就滚列表、到边界停住；列表不能滚才翻页；累积量 `>=8.0` 才触发，反向或停顿 0.18 s 丢弃余量（`src/app.rs:1949-1997`）。
- 页标题是"两段式品牌文案"（"番茄+专注"、"待办+清单"、"当地+天气"），且音乐/日历/健康/置物架四页的标题由页面自己画，`page_title()` 直接 `return`（`src/app.rs:3095-3115`）。

### 3.3 二级形态：三种，不是一种

1. **岛旁徽标 → 岛旁详情卡**（`notice` / `notice_details`）
   - 徽标贴在岛体右侧，宽 44 弹簧槽（`src/app.rs:1868`、`notice_rect()` `2483-2487`）。
   - 详情卡从徽标下方展开，靠近屏幕右缘时**向左翻**并夹在屏幕内（`src/app.rs:2488-2495`），点外部关闭（`src/app.rs:2134`）。
2. **岛旁未读胶囊**：展开后出现在面板旁，超过 1 条时点它"展开面板挑选"，内部可竖向滚动，上下边缘各一条淡指示条（`src/app.rs:2400-2437`、`2463-2465`）。
3. **真正的独立 OS 子窗口**（egui immediate viewport）：
   - 设置：690×560，最小 600×450（`src/extras.rs:1458-1461`），`with_active(false)` + 首帧后才 `Visible(true)`，主题随深浅色（`src/extras.rs:1472-1480`）。
   - 邮件全文：700×620（`src/mail_reader.rs:85-86`）。
   - 更新窗（`src/updates.rs:173-174`）、和风天气配置教程窗（`src/weather_source_ui.rs:442-443`）。

岛内没有"路由级弹层"：日历大卡、邮件详情都是**换页内布局**（`expanded_height()` 变高，`src/app.rs:1814`），不是覆盖层。

**对 Web/React 的移植含金量**：中 —— "单页 + 箭头 + 豆"和"徽标→详情卡"很容易用 React 状态复刻，且比 tab 更适合窄岛；但"滚轮先喂列表再翻页""达到 8.0 才翻页"这类阈值是为触摸板/高精度滚轮调的，直接照抄在网页上会显得迟钝（推断，需实测）。独立子窗口那套在 Tauri 里对应"另开一个 `WebviewWindow`"，与 egui viewport 只是形式相似，不能直接搬。

---

## 4. 页面模型

### 4.1 页面清单（以源码常量为准）

`PAGE_NAMES: [&str; 9] = ["音乐","专注","健康","置物架","待办","邮箱","AI 额度","日程","天气"]` —— `src/app.rs:81`。对应下标常量 `MUSIC_PAGE=0 … WEATHER_PAGE=8`（`src/app.rs:25-36`），每页一个设置分页 `PAGE_SETTINGS_TABS: [1,2,3,5,4,7,11,8,12]`（`src/app.rs:82`）。

**注意：`src/pages.rs:1` 的模块注释还写"五个页面：音乐 → 专注 → 饮水 → 置物 → 待办"，与 9 页的常量不一致，是过期注释。** 以 `PAGE_NAMES` 为准。

分派是硬编码 match，没有注册表：`render_page()` → `page_music/page_focus/page_water/page_shelf/page_todo/page_mail/page_quota/page_weather/page_calendar`（`src/app.rs:3157-3170`）。

### 4.2 一个页面内部的"卡片/行"结构：**没有统一行渲染器**

- 页面坐标系是固定的面板局部坐标（419×140，"文字 y 是基线"）——`src/pages.rs:1-2`。
- 每页自己用绝对坐标画，行高互不相同：
  - 置物架：横向文件槽，`slot=68.0`、中心 209.5、最多 5 个可见，超出显示"1–5 / N · 滚轮查看"（`src/pages.rs:716-720`、`668`）；每个文件是图标 + 文件名 + 元信息 + 右上角删除点 + 右键菜单（`src/pages.rs:727-778`）。
  - 待办：竖向行，`row_y(r)=46.0 + r*22.0`，非编辑时 `cap=3` 行，编辑时 2 行（`src/pages.rs:934,948`）。
  - 邮箱：`row_h` 两档 `21.5`（无验证码）/ `34.0`（有验证码），并用 `egui::ScrollArea::show_rows` 做虚拟化（`src/pages.rs:1111,1154`）。
  - 音乐：绝对坐标按钮组（播放 210.5、上一首 162、下一首 258、音量 367…），`src/pages.rs:121-140`。
- 唯一被复用的抽象不是"行组件"，而是**画布对象 `Card`**：把面板局部逻辑点映射到屏幕，并自带裁剪（`clipped`）、整体透明度（`faded`）、局部缩放（`scaled`）、"只画不响应点击"（`ghost`）与 `live` 开关；翻页时旧页用 `ghost()` 画，"只画不响应点击，也不会和新页抢 id"（`src/paint.rs:1-4,17-72`）。
- 唯一的"统一"来自外部：`page_title()`（只有部分页用）与 `nav()`（箭头 + 豆）。列表类控件（卡片、胶囊按钮）是 `paint.rs` 里的过程式函数，不是数据驱动组件。

### 4.3 页面开关与排序的数据模型

| 关注点 | 结构 | 字段 | 默认 | 持久化 |
|---|---|---|---|---|
| 页面开关 | `[bool; 9]` | `visible_pages` | `[true; 9]` | `settings.txt` 的 `visible_pages=010111111`（位串） |
| 页面排序 | `[usize; 9]` | `page_order` | `[0,1,2,3,4,5,6,7,8]` | `settings.txt` 的 `page_order=5,2,0,1,3,4,6,7,8`（CSV） |
| 常驻栏排序 | `Vec<usize>`（槽位索引） | `resident_order` | 空 = 用 `DEFAULT_ORDER` | `settings.txt` 的 `resident_order=1,9,0,5,2,6,7` |

出处：结构 `src/model.rs:219-220,227`；默认值 `src/model.rs:292`；加载与校验 `src/model.rs:345-372`（`resident_order` 用 `bar_layout::valid_order` 校验，`page_order` 要求 9 个互不重复的下标，8 项旧配置自动补天气页到末尾）；保存 `src/model.rs:448-450`。

配套规则（都写在代码里，不是文档）：

- **不能关到零页**：关最后一个页面被拒绝（`src/app.rs:1600-1603`），加载时若全 false 则强制打开第 0 页（`src/model.rs:421`）。
- **关页 = 关模块**：`module_on(page) == visible_pages[page]`，关闭后后台同步与提醒一起停（`src/app.rs:1574-1583`）；关专注页会顺手停计时器（`src/app.rs:1604-1605`）；旧的两层开关会迁移成页面开关（`src/app.rs:1587-1598`）。
- 常驻栏顺序校验很严：必须正好 7 项、且 7 个槽位各出现一次（`src/bar_layout.rs:21-23`）；旧 6 项配置会把天气插到时钟右边（`src/model.rs:345-351`）。
- 设置里拖拽改序：`resident_order_settings()` 用 DnD 拖图标，释放时 `order.remove(from); order.insert(to, slot)` 再写回（`src/resident_settings.rs:53-95`）；页面顺序的拖拽在设置页（`src/extras.rs:1596-1604`）。

数据落盘位置：`%APPDATA%\Daozai\settings.txt`，可用 `DAOZAI_DATA_DIR` 整体改目录（`src/model.rs:5-25`）；写盘是 `create_new` 临时文件 + `sync_all` + rename（跨卷回退 `MoveFileExW`）的原子写（`src/model.rs:65-99`）。

**对 Web/React 的移植含金量**：**低（页面内结构）+ 高（页面开关/排序模型）** —— 页面内那套绝对坐标硬编码没有任何复用价值；但 `visible_pages: bool[9] + page_order: number[9] + resident_order: number[7]` 这三份纯数据的状态、校验规则（不许空、不许重复、旧配置迁移）和"关页即关模块"的语义，可以直接落到 Zustand + SQLite/JSON。

---

## 5. 状态与降级

### 5.1 断网

- **没有全局离线指示**。`Env::network: Option<bool>` 只驱动吉祥物表情：`pet.worried = … || env.network == Some(false)`（`src/app.rs:125-126,3034`）。
- 各页自己表达：
  - 天气：有缓存就继续显示，`offline = weather.error.is_some()`，`stale = offline || age > 3600`，更新时间用 `WARN` 色（`src/weather_ui.rs:978-984`），tooltip 追加"，当前显示的是缓存"（同处 `985-988`）；无缓存时三态空状态"正在获取 / 天气暂时取不到 + 错误原文 / 还没有天气数据 + 点刷新"（`src/weather_ui.rs:965-975`）。断网后退避刷新间隔拉长到 120 s（`src/weather.rs:618`，测试 `src/weather.rs:940-945`）。
  - AI 额度：`stale` 或"非加载中且无快照"时，图标右下角画一个橙色小点（`src/quota_ui.rs:381-385`）；文字色随之转灰（`src/quota_ui.rs:389,403`）；无数据时 tooltip 显示"正在更新"或"额度暂不可用"（`src/quota_ui.rs:406`）。
  - 邮箱：连接状态文案 `Status::Idle => "未连接"`（`src/mail.rs:253`）。

### 5.2 未连接 / 未登录 / 登录过期

一律走"provider 提供一句人话错误 + 冷却秒数"，在页面内当文案显示，不弹窗：

- `kiro_quota.rs:68`：`ureq::Error::Status(401|403) => ("Kiro 登录已过期，请打开 Kiro 重新登录后刷新额度", 0)`。
- `workbuddy_quota.rs:58`：`Transport => "暂时无法连接 WorkBuddy 官网"`，`Expired => "官网登录已过期，请重新连接 WorkBuddy"`。
- 天气/额度/日历的失败不弹窗：日历"失败不弹窗，只累计次数（连续两次才显示红字）"（`src/app.rs:1147`）。
- 首次未配置时有一次性引导：`calendar_prompt` 在岛上给一次"接入飞书日历"提示，点开设置或关掉后置 false（`src/model.rs:272-274`、`src/app.rs:1437`）。

### 5.3 遮挡避让（前台窗口挡住岛）

三档设置：`browser_minimal`（总开关）、`avoid_browsers`（内置浏览器名单）、`avoid_apps: Vec<(path,name)>`（自定义，本机记住完整路径）——`src/model.rs:214-218`，加载/保存见 `src/model.rs:342-347,445-447`。

界面承诺的文案就是行为定义："下列应用遮住岛时，岛会收成细线"（`src/avoidance.rs:46`），"切到插件浮窗时，宿主窗口仍遮住岛就会继续避让"（`src/avoidance.rs:82`）。触发后岛体收成极简细条且点穿（`effective_minimal() = minimal || browser_minimal_active`，`src/app.rs:1766`）。

判定是实现重点：

- 内置浏览器名单是 18 个进程名硬编码（`is_browser_process`，`src/system.rs:436-441`）。
- 顶部停靠的重叠判定**不用窗口矩形，而用岛体真实中心**：`center = island.left + WIN_W*scale/2`，`half = PW*scale/2`，再与浏览器顶边比较（`src/system.rs:443-451`）。
- 左右停靠用另一套：画布 500×600 中心 + `PH` 半高 + `SIDE_BAR_W` 竖条（`src/system.rs:453-464`）。
- 前台窗口若是"被拥有的插件浮窗/对话框"，会沿 `GW_OWNER` 链向上找真正遮岛的宿主窗口（`src/system.rs:517-553`）；识别自身进程时返回 `None` 以沿用上次状态，避免自己弹窗导致反复切换（`src/system.rs:472-473`）。
- 被遮挡后**不隐藏**，而是改极简形态；`avoidance.rs:46` 的"收成细线"即 `(BAR_W_MIN, BAR_H_MIN) = (44, 4.5)`。

### 5.4 全屏应用在前台

一条纯函数：`hide_for_fullscreen(enabled, fullscreen, island) = enabled && fullscreen.is_some() && fullscreen == island`——只有**岛所在那块屏**的全屏才隐藏（`src/display_layout.rs:310-313`，多显示器用例在 `315-331`）。

全屏判定（难在"最大化"和"全屏"的区分）：

- 前台窗口矩形盖满其所在屏幕 → 候选（`covering_monitor()`，`src/system.rs:250-269`）。
- 若同时 `IsZoomed` 且**客户区盖不满整屏**，判为普通最大化、不隐藏；否则隐藏——"不看样式位"，因为有无畏契约这类"保留标题栏样式但不画标题栏"的游戏（`src/system.rs:270-277`，回归用例 `379-405`）。
- 桌面类窗口（`Progman/WorkerW/Shell_TrayWnd`）和自己进程的窗口一律不算全屏（`src/system.rs:320-332`）。
- 全屏程序切到自己的插件面板/对话框时**不闪**：`keeps_fullscreen()` 在"前台为空"或"新前台是同一程序的非 app 窗口/被拥有窗口"时继续隐藏（`src/system.rs:222-236`，用例 `407-433`）。
- 隐藏时保留事件循环、只清空窗口区域，并同步隐藏独立的分层显示窗口（`src/main.rs:661-665`、`src/layered.rs:251-275`）。

### 5.5 多显示器跟随与切换

- 枚举：`EnumDisplayMonitors` + `EnumDisplayDevicesW`，用 `DeviceID` 作**稳定 id**，label 里带"显示器 N · 型号 · W×H · 主屏"（`src/display_layout.rs:24-47`）。
- 选择：`selected(displays, display_id)` → 指定 id → 主屏 → 第一个，三级回退（`src/display_layout.rs:19-22`）；指定屏不在线时设置页显示"所选屏幕未连接"（`src/extras.rs:1699`）。
- 摆放：`placement_bounds()` 在开启"避开顶栏"且占用小于屏高 1/3 时，把顶边换成 `work_top`（`src/display_layout.rs:10-17`）。
- 位置是**比例**不是像素：`island_offset ∈ [-100,100]` 映射到 `-1..1`，换算成实际可移动范围 `(屏宽/2 - 240*scale)`（`src/display_layout.rs:59-76`），"换屏、改系统缩放或调整岛体大小后仍保持相同的相对位置"（同处注释）。
- 侧边停靠有独立原点计算 `side_origin()`（`src/display_layout.rs:78-88`），并且 OLED 位移预留 `shift_slack()` 保证展开面板不出屏（`src/display_layout.rs:90-106`）。
- DPI：窗口按 `ctx.pixels_per_point()` 重新摆放，缩放变了就重算（`src/main.rs:378-425`，`place_on_display()` 在 `src/native.rs:547-567`）。

**对 Web/React 的移植含金量**：**高（规则层）+ 低（实现层）** —— 全屏/最大化判定、只隐藏"岛所在屏"、比例化位置、三级显示器回退，这些规则可以直接写成 Rust/Tauri 侧的纯函数并单测（它们本来就是纯函数，见各 `mod tests`）；具体用到的 `EnumWindows`/`GW_OWNER`/客户区矩形等在 Tauri 里要换成 `windows` crate 的等价调用，属于重写而非移植。断网/未登录那套"一句人话 + 冷却时间 + 页面内文案"的降级约定也是可直接抄的产品规则。

---

## 6. 视觉系统

### 6.1 皮肤是怎么抽象的：**枚举 + 调色板数据 + 画完后整体换色**

- 皮肤是 5 个枚举值：`Skin::{Classic, Cream, GlassLight, GlassDark, Fluid}`，每个自带 `key()`（持久化字符串）、`label()`、`description()`、`is_glass()`（`src/model.rs:101-135`）。用户可见名：经典 / 悬浮云 / 奶油 / 毛玻璃·浅 / 毛玻璃·深（`src/model.rs:122-124`）。
- **皮肤与形状、停靠边正交**："岛体配色皮肤（与形状独立，可任意组合）"（`src/model.rs:101`）；README 也写"五款皮肤 × 两种形态，自由搭配"（`README.md:39`）。
- 落地方式不是"多套组件"，而是**一帧画完后对图形列表统一换色**。模块注释直说："岛上的页面、图标与控件都按黑底白字设计，颜色散落在几十处绘制代码里。这里不逐处改写，而是在一帧画完之后对岛体内容的图形统一换色"（`src/skin_paint.rs:1-8`）。
- 皮肤本身是**数据**：`Palette { paper, ink, accent:Option, dark_alpha, lift, darken, chip }`（`src/skin_paint.rs:12-28`），三份常量 `CREAM / GLASS_LIGHT / GLASS_DARK`（`src/skin_paint.rs:31-35`）。换色函数按"是否中性色（max-min<0.16 或 max<0.14）"分两支：中性色按亮度在 paper↔ink 之间插值，彩色仅把"岛仔自己的主题蓝"换成 `accent`，其余彩色保持色相（`src/skin_paint.rs:90-133`，蓝色白名单在 `60-76`）。
- 例外：`Classic` 和 `Fluid` 的 `skin_palette()` 返回 `None`，即**不参与换色**（`src/app.rs:2497-2500`）。所以严格说：3 款"浅色系"皮肤是数据驱动的后处理，`Classic` 是"什么都不做"，`Fluid` 是**独立的另一套动画实现**（`src/fluid.rs` 共 502 行；底色 `self.fluid.compose(...)`，`src/app.rs:2519`）。
- 执行入口：进绘制前记 `shape_count()` 起点（`src/app.rs:2064`），整帧画完后取终点，用 `keep_colors`（带纹理图形等不该换色的区间）在 `[content_from, end)` 里挖洞，得到若干区间再 `recolor_layer(ctx, layer, &ranges, &palette)`（`src/app.rs:2194-2202`，实现 `src/skin_paint.rs:262-296`）；浅色皮肤还要给"彩色块"补一层纸色蒙版（`src/skin_paint.rs:266-273`）。`palette` 由 `skin_palette()` 给出（`src/app.rs:2031`）。带纹理的图（专辑封面、应用图标）原样保留，单色图标纹理需显式登记才会换色（`src/skin_paint.rs:37-56,182-186`）。
- 设置页有**同一套绘制代码的预览**：`resident_order_settings()` 里按当前皮肤/形态画一条 30 高的预览岛（`src/resident_settings.rs:28-45`），预览底色单独算 `preview_fill()`（`src/app.rs:2502-2509`）。

### 6.2 毛玻璃 / 透明度 / 光晕 / 描边在 egui 里怎么落地

- **模糊不在 egui 里**。是 DWM/合成器侧的一块模糊底板：`DwmEnableBlurBehindWindow`（`src/native.rs:143-154`）+ 独立的 `composition::Backdrop` 层按岛体轮廓逐段摆位（`src/native.rs:669-704`），并把轮廓换算成模糊块 `blur_pieces()`（`src/app.rs:400-420` 的测试展示了换算规则）。系统"透明效果"关掉时直接不用模糊，改自绘半透明底（`src/native.rs:160-170`）。
- **着色量按 WCAG 反算，不是拍脑袋**：目标对比度 `TEXT_CONTRAST = 4.8`，用二分求出"刚好够白字"的 dark tint（`glass_tint()`/`light_tint()`，`src/glass.rs:116-139`；二分实现 `75-100`）。有模糊时最浅 0.20，无模糊时最深钳到 0.90，因为"背后细节仍然清楚，需要更深的烟熏才压得住纹理"（`src/glass.rs:118-131`）。
- 数值来源写明白了：整套玻璃参数"逐条取自 oyenza-studio（MIT）"，含 `SMOKED_OPACITY=0.82`、`TINT_MIN/MAX=0.34/0.85`、`RIM_STRENGTH=0.80`、`RIM_FACING_MIN=0.30`、`GLOW_STRENGTH=0.09`、`FROST_LO/HI=3/9`、`SATURATION=1.45`、`DISPERSION=0.03`、`GROUND_DARK=(0x1C,0x1C,0x1E)`（`src/glass.rs:1-35`）。
- **玻璃"厚度"是一个 0..1 的标量**：`thickness(height) = ((h-37)/(220-37)).clamp(0,1)`，"0 = 收起的小药丸，1 = 展开的面板"（`src/glass.rs:37-40`）；它再喂给阴影 `shadow_alpha = (0.12 + 0.06*thick + 1.1*busy).clamp(0.12,0.34)`（`src/glass.rs:42-45`）。这是一个很干净的"用几何推导材质强度"的范式。
- **描边/边缘高光**：只有 1px 白 alpha 60 的内描边（`src/resident_settings.rs:38-44`；岛体侧 `src/app.rs:2129-2131`），rim 基础强度 `0.80*0.30 = 0.24`（`src/glass.rs:111-114`）。
- **光晕/阴影**：都不是 shader，而是多层近似——胶囊阴影是 4 层不同半径的黑色半透明（`src/app.rs:74-80`），呼吸光晕是径向圆（`src/paint.rs` 的 `glow`，用例 `src/pages.rs:277-279` `0.30 + 0.25*run*breathe`）。抗锯齿靠 `feather = 1/ppp` + 逐行羽化（`src/app.rs:2016`、`src/shape.rs:1-4`）。
- **背景明暗采样**：毛玻璃在岛体外侧取 7 个点估计身后明暗（顶部/侧边两套坐标，`src/side_dock.rs:98-113`），合成时"取平均色与最亮样本的中点，偏向亮处，因为白字最怕的是亮背景"（`src/glass.rs:144-157`）。着色量随采样用 `anim::approach(..., 3.0, dt)` 平滑（`src/app.rs:1837-1840`）。
- 字体/字号也是 token 表：`size::{TITLE 14.5, DATE 11, CLOCK 12.5, PILL_CLOCK 15.5, HERO 29, BODY 11.5, SMALL 11, TINY 10}`（`src/theme.rs:56-65`），三档字重 `Regular/Semibold/Bold` 各是一个 `FontFamily`（`src/theme.rs:38-52`），中文字号单独一套（注释 `src/theme.rs:54-55`）。

**对 Web/React 的移植含金量**：**中（视觉策略）+ 低（实现）** —— "皮肤 = 一份调色板数据 + 对渲染结果统一换色"这个思路在 Web 上有更干净的等价物（CSS 变量 / `color-mix` / 一层 `filter`），不值得学它的后处理；但"对比度反算着色量""玻璃厚度→阴影强度""7 点采样取亮侧"这三条**可测的视觉规则**值得照抄成纯函数 + 单测。真实毛玻璃在 Tauri 里应走窗口级 blur（`window-vibrancy` 一类）而不是在 DOM 里画。

---

## 7. 工程取舍

### 7.1 为什么选 egui：**仓库里没有自述**

老实说：**未能确认**。三处可能的自述都没有内容：

- `AGENTS.md` 只有 2 行，且内容是交付纪律（覆盖 `target/.../release/daozai.exe`、核对哈希），**与选型无关**。
- `CONTRIBUTING.md` 只讲本地开发、代码导航、提交要求，没有任何选型理由（`CONTRIBUTING.md:1-42`）。
- `CHANGELOG.md` 283 行全是修复记录，没有一篇"为什么用 egui"（`CHANGELOG.md` 全文 grep 只命中 1 处 OpenGL 报错修复）。

能引用的只有两处**间接自述**：

1. `README.md:22`："岛仔使用 Rust 和 egui 构建，**不依赖 Electron**。" —— 唯一的价值主张：不要 Chromium 那一层。
2. `docs/DEPENDENCIES.md:7-8`：他们 **fork 了 `eframe` 和 `egui`（都基于 0.31.1）**，理由是"处理 Windows WGL 上下文复用、岛体缩放和窗口焦点"、"为不同缩放倍率维护独立的字体纹理"。这反过来说明（推断）：选 egui 的代价是需要自己维护 UI 框架 fork 才能满足这个形态，而他们接受了这个代价。

（推断，仅作线索）结合 `src/native.rs:1-10` 那段"对齐原版实测（`BUILD-ORDER-v1.md` §1/§5）"的注释可知：这个项目是**照着一个已有的商业级同类产品做像素级复刻**，选择能精确控制 Windows 窗口样式/区域/命中的技术栈是刚性需求，egui + 直接 `windows` crate 调用满足这点，Web 技术栈反而要绕。

### 7.2 这套形态在 egui 即时模式里怎么实现

**窗口创建**：单个 `WS_POPUP` 透明置顶窗口，`with_decorations(false).with_transparent(true).with_active(false).with_taskbar(false).with_always_on_top().with_visible(false)`，初尺寸 `CANVAS_W × WIN_H`（`src/main.rs:1080-1090`）；样式再在原生侧补齐 `WS_EX_TOPMOST|TOOLWINDOW|NOACTIVATE`（`src/native.rs:1-10`、`328-356`）。首帧先隐藏，定位成功后才 `Visible(true)`，避免闪一下（`src/main.rs:415-425`）。设置/邮件全文等是 egui 的 **immediate viewport 子窗口**，各自有独立 HWND（`src/extras.rs:1458-1461`、`src/mail_reader.rs:85-86`）。

**每帧布局**：没有保留式 UI 树。`main.rs` 每帧 `CentralPanel::show()` → `self.app.frame(ui, win, &env)`（`src/main.rs:600-608`），`frame()` 里顺序做：推进计时器 → 算常驻栏 `Layout`（`src/app.rs:1874-1885`）→ 用 `Motion` 把位置弹簧插值（`src/bar_layout.rs:119-145`）→ 处理输入 → `morph()` 更新展开/收起 → 画 → 返回 `FrameOut { region, glass, hit, …, repaint_after }`（`src/app.rs:423-445`）。

**动画状态放哪**：全放 `App` 结构体的字段里，每帧 `step(dt)`。弹簧自己就是状态（`Spring { pos, vel, target }`，`src/anim.rs:7-14`）；展开用 `w`/`h` 两个弹簧（`src/app.rs:2814-2857`），常驻图标每个槽一个弹簧（`src/bar_layout.rs:119-145`），页码豆、翻页位移、拖拽抬起、水面环……各是一个字段（`src/app.rs:2855-2866,2863-2866`）。`dt` 来自外部时钟并钳到 0.1（`src/app.rs:1822-1826`），即"时间一律来自 `Env::t`，不读系统时钟，所以录屏可逐帧复现"（`src/app.rs:1-4`）。

**避让检测怎么算**：**不在 egui 里，也不在绘制帧里**。`system::observe()` 后台线程按 `PollClock` 采样系统状态与 `fullscreen()`（`src/system.rs:38-66`）；前台遮挡由 `native.browser_at_top()` 在每帧循环里调用（`src/main.rs:331-334`），内部是 `GetForegroundWindow` + 进程名 + 矩形相交（`src/system.rs:466-553`）。egui 侧只消费 `env.browser_at_top: Option<bool>`。

**窗口区域与命中区分家**：`SetWindowRgn` 决定"画到哪"（区域），`HIT` 静态表 + `WM_NCHITTEST` 返回 `HTTRANSPARENT` 决定"点到哪"（`src/native.rs:29-30,275-285,637-668`）；两者都不等于绘制内容，且区域更新有哨兵值防重复设置（`src/native.rs:530`）。极简细条干脆切换成 `WS_EX_TRANSPARENT|WS_EX_LAYERED` 全点穿（`src/native.rs:744-757`）。

**渲染后端兜底**：部分 AMD/OpenGL 后端读不到 alpha → 改用"岛仔窗口不透明度 1/255 + 上方紧贴一个鼠标穿透的分层显示窗口"（`src/layered.rs:1-19,226-249`）；读回画面没 alpha 就按轮廓多边形算覆盖率当 alpha（`src/layered.rs:54-110`）；读回按 33ms 节流，脏检查用画面哈希（`src/layered.rs:30-43,22-28`）。

**重绘调度**：按需分级——交互形变 1/60、持续动效 1/30、宠物表情 1/20、睡眠 1/10、静态 1 s（`src/app.rs:2256-2257`），并补回 egui 会预减的一帧（`src/main.rs:885-889`）；OLED 位移用 `request_repaint_after` 精确到步边界，"不额外起线程、不做高频轮询"（`src/oled_shift.rs:63-71`）。

### 7.3 哪些对我们（Web/React 声明式 + Tauri 多窗口）有借鉴价值

**值得借鉴（可直接翻译成产品/状态规则）**：

1. **"形态 = 状态机的输出"而非"两套布局"**：收起/展开是同一个 `w`/`h` 弹簧的两个目标值，页面内容只做"揭开"裁剪与淡入（`src/app.rs:1813-1815,2066-2068,2793-2867`）。React 里对应"一份 DOM + CSS 变量驱动尺寸 + 内容延迟淡入"，比条件渲染两棵树更接近它"不跳变"的手感。
2. **意图缓冲/离开宽限**：200/120 ms（`src/app.rs:86-89`），以及"极简模式延长到 400 ms"（`src/app.rs:87`）。这两个数可以直接当交互规范。
3. **可打断弹簧**：目标随时可改、速度保留（`src/anim.rs:1-45`）。Web 上要用 rAF 自写，`transition` 做不到；这是"丝滑"的关键，值得为它写一个 20 行的 `useSpring`。
4. **几何全部常量化 + 按页高度表**（`src/app.rs:23-54,1813-1815`），以及"比例化位置"（`src/display_layout.rs:59-76`）——这是多显示器/多缩放下不跑偏的根本。
5. **页面/常驻栏的纯数据模型 + 严格校验 + 旧配置迁移**（`src/model.rs:345-372`、`src/bar_layout.rs:21-23`）。这正是圭表"可定制内核"需要的形状。
6. **命中区 ≥ 绘制区**（`src/side_dock.rs:82-96`、`src/app.rs:2292-2313`）：贴边元素必须在"屏幕最边上"也能触发。
7. **避让/全屏/多屏的判定写成纯函数并单测**（`src/display_layout.rs:310-331`、`src/system.rs:222-236` 的 `keeps_fullscreen`、`src/oled_shift.rs:73-135`）。这部分逻辑与 UI 框架无关，可以直接在 `src-tauri` 里落成 Rust 纯函数 + 单测。
8. **降级一律"页面内一句话 + 冷却"**：不弹窗、不阻塞（`src/kiro_quota.rs:68`、`src/weather_ui.rs:965-988`、`src/app.rs:1147`）。
9. **皮肤作为数据层做后处理**（`src/skin_paint.rs:1-8,12-35`）：理念可借——但 Web 上有更好的等价物；真正值得抄的是"对比度反算透明度"（`src/glass.rs:75-139`）与"厚度→阴影"的映射（`src/glass.rs:37-45`）。
10. **重绘分级**（`src/app.rs:2256-2257`）在 Web 上对应"静止时停掉 rAF"——这是长驻窗口能省电的关键，值得照做。

**egui / Win32 专属、移植无意义**：

1. `SetWindowRgn` 轮廓裁剪、`HIT` 表 + `WM_NCHITTEST` 的 `HTTRANSPARENT`、`WS_EX_NOACTIVATE/TOPMOST/TOOLWINDOW`、`SetLayeredWindowAttributes`（`src/native.rs` 全文）。Tauri/WebView2 下窗口是不透明矩形，"岛形"只能用 CSS 透明 + 内容自绘，命中也只能靠 DOM 命中区。
2. **逐像素分层窗口兜底 + 截图读回 + 覆盖率 alpha**（`src/layered.rs` 全文）：这是为"部分显卡读不到 alpha"打的补丁，WebView2 没有这个问题。
3. **`Card` 绝对坐标画布 + 每页手写坐标**（`src/paint.rs:17-72`、`src/pages.rs`）：在 React 里应换成 flex/grid + 组件化，照抄会得到不可维护的像素墙。
4. **`skin_paint::recolor_layer` 事后改图形列表**（`src/skin_paint.rs:262-296`）：依赖 egui 的 `graphics_mut`/`Shape` 列表，Web 上无对应物，也不该有。
5. **DWM 模糊底板 + `blur_pieces` 每帧重建**（`src/native.rs:669-704`、`src/composition.rs`）：应换成窗口级 vibrancy 或 CSS `backdrop-filter`。
6. **immediate viewport 子窗口**（`src/extras.rs:1458-1461`）：在 Tauri 里是另开 `WebviewWindow`，机制不同，只有"子窗口先隐藏、首帧后再显示、主题跟随"这些细节可借。
7. **`ctx.animate_bool_with_time` / `ctx.data_mut` 临时状态**（`src/pages.rs:45`、`src/weather_ui.rs:999-1004`）：egui 的 id 作用域动画，React 里用 `useState`/`useRef` 重写。
8. **`Store`/`ROOT` 视图与 `raw_input_hook` 过滤输入**（`src/main.rs:351-357`）：egui 特有的事件拦截点。

**对 Web/React 的移植含金量**：**高（状态机与规则）／低（渲染与窗口技巧）** —— 如果只拿一样东西，就拿 2.3 的弹簧参数 + 2.1 的 `want` 表达式 + 4.3 的三份数据模型；如果拿了一堆 `SetWindowRgn`/分层窗口的代码，等于把 Windows 的坑搬进 Tauri。

---

## 8. 未能确认 / 存疑清单

1. **"为什么选 egui"没有任何作者自述**：`AGENTS.md`（2 行）、`CONTRIBUTING.md`、`CHANGELOG.md` 均无选型理由；只有 `README.md:22` 的"不依赖 Electron"和 `docs/DEPENDENCIES.md:7-8` 的 fork 记录。任何更强的归因都是推断。
2. **`BUILD-ORDER-v1.md` 与 `CHANGES-v0.5.5.md` 不在本仓库**：前者被 `src/native.rs:3` 引用（原版实测数据来源：region 179×34@(230,0)、命中区 143×22@(253,5) 等），后者被 `src/glass.rs:3` 引用。这两个文件在 depth-1 克隆里不存在，**原版精确几何无法核对**。
3. **常驻栏额度环的数量上限**：代码里没有"最多 N 个"的常量。`bar_layout.rs:49` 会为超额自动延长槽位，`bar_layout.rs:224` 的测试穷举到 8 个，但产品层面是否有上限**未能确认**。
4. **`pages.rs:1` 注释与 9 页常量矛盾**：注释说"五个页面"，`PAGE_NAMES` 是 9 个（`app.rs:81`）。以常量为准，但注释过期说明这个文件的注释不完全可信。
5. **"自动收起是否有兜底定时"**：全文未找到"展开 N 秒后收起"的计时器；只有 `forced_open_until`（保底不收起）。若原版有该行为，本仓库未实现。
6. **热键唤起**：`native.rs:10` 明说不注册键盘钩子，全文也没有 `RegisterHotKey`；因此"用热键展开/收起"这个常见形态**不存在**（不是没找到，是明确没有）。
7. **`keep_colors` 的不完整核对**：机制已确认（`src/app.rs:2196-2200`：在 `content_from..end` 里挖掉 `keep_colors` 登记的区间）。但"哪些绘制点登记了 `keep_colors`"我只核对了未读胶囊与徽标两处（`src/app.rs:2121,2132`），其余调用点未逐条穷举。
8. **`skin_paint` 的 `toned_spans`（`src/skin_paint.rs:263` 调用）具体如何界定"已着色区间"**未展开读；第 6 节关于换色范围的结论基于模块注释与 `map_color` 的行为，未覆盖全部边界。
