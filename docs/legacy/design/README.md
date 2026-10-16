# 设计参考资料（docs/design）

## 这个目录里是什么

| 文件 | 说明 |
|---|---|
| [DESIGN-apple.md](DESIGN-apple.md) | **Apple 设计语言的 token 级分析**（562 行，36.2 KB）。带 YAML frontmatter 的设计 token 系统（颜色 / 字体阶梯 / 间距 / 圆角 / 组件）+ 颜色与排版章节 + Do's and Don'ts + 响应式断点表 + Known Gaps |

**来源与版本**：从 `D:\Download\DESIGN-apple.md` 复制入库（2026-10-13），SHA256 前缀 `83FBC614443A9B3D`。
与 `D:\Code\ToDo\DESIGN-apple.md` 哈希完全相同（同一份文件）。

> ⚠️ **这是一个外部快照，不要修改它。** 它是参考资料、不是规格。需要调整设计方向时，在 `docs/` 下**新建**自己的设计规格文件，并在其中引用它。

---

## ⚠️ 使用前必须知道的三个盲区（原文 `Known Gaps` 已自述）

这份文档质量很高，但它**分析的对象是 Apple 的营销页**，不是生产力工具。直接照搬会出问题：

| 盲区 | 原文依据 | 对本项目的影响 |
|---|---|---|
| **它是营销页分析，不是密集信息界面** | 描述为"把营销变成博物馆展厅""以产品摄影为主体""edge-to-edge 产品瓷砖交替明暗" | 圭表是**高密度信息工具**（时间网格、待办列表、一年 365 格热力图）。它的 token 与排版语汇可以取，**留白节奏与大幅摄影的布局不能照搬** |
| **没有表单校验与错误态** | Known Gaps 第 1 条："Form validation and error states were not surfaced；only the neutral search input is documented" | 圭表满屏都是表单（新建任务/日程/课程/目标）。**校验提示、错误态、空状态必须自己设计** |
| **没有深色模式** | Known Gaps 第 4 条："Dark-mode counterparts ... were not surfaced；the system documented is the daytime/light-dominant variant" | 圭表深色是主力场景（睡前复盘、长时间使用）。**深色色板必须另行设计** |

**三者关系**：`/frontend-design` skill 提供**方法论与反模板自查**；`DESIGN-apple.md` 提供**可复用的 token 与排版语汇**；规格 §3 需求 5 与 §18.3 的**信息密度原则与视觉底线**约束这一切在高密度工具界面上成立。

---

## 怎么用（给未来的编码 agent）

```
做任何 UI / 配色 / 排版 / 布局 / 组件样式 / 动效 / 主题代码之前：

1. ✅ 先加载 /frontend-design skill，按它的流程走：
   brainstorm 设计计划（颜色 4–6 个具名 hex / 2+ 字体角色 / 布局概念 + ASCII 线框图 / signature 元素）
   → 对照 brief 自查「这一版是不是我给任何类似页面都会产出的默认答案」→ 修正
   → 再写代码，严格遵守修正后的计划

2. ✅ 再打开 DESIGN-apple.md，取它的：颜色语汇、字体阶梯、间距系统、圆角语法、Do's and Don'ts

3. ✅ 深色模式、表单错误态、空状态：自己设计（这是它的盲区）

4. ✅ 遵守规格 §18.3 的视觉底线 V-1 ~ V-7
   （token 化 / 颜色即语义 / 信息密度优先 / 键盘可达 / 尊重 reduced motion / 触达 ≥44px / 响应式）

5. ✅ 把最大的设计投入放在热力图与时间网格上（规格 §18.4 的 signature 建议）
```

---

## 关键 token 速查（从 DESIGN-apple.md 提取，仅供索引，细节以原文件为准）

| 类别 | 值 |
|---|---|
| 唯一强调色 | Action Blue `#0066cc`（深色面用 Sky Link Blue `#2997ff`）；hover/focus `#0071e3` |
| 文字 | ink `#1d1d1f`；次要 `#333333` / `#7a7a7a`；深色面文字 `#ffffff` |
| 画布 | `#ffffff` / 浅灰 `#f5f5f7` / 珍珠面 `#fafafc`；深色瓷砖 `#272729` / `#2a2a2c` / `#252527`；纯黑 `#000000` |
| 分隔线 | hairline `#e0e0e0`；软分隔 `#f0f0f0` |
| 字体 | 显示用 **SF Pro Display 600**（负字距 `-0.28 → -0.374px`）；正文 **SF Pro Text 400 / 17px / 行高 1.47** |
| 字重阶梯 | 300 / 400 / 600 / 700 —— **刻意没有 500** |
| 圆角 | `sm`（紧凑工具）/ `lg`（工具卡）/ `pill`（按钮、搜索框）；**不混用** |
| 阴影 | **只有一个**：`rgba(0,0,0,0.22) 3px 5px 30px`，**只给产品图像**，卡片/按钮/文字一律无阴影 |
| 内容宽度 | 锁定 1440px；关键断点 1068 / 833 / 734 / 640 / 480 |
| 按下态 | `transform: scale(0.95)`（全系统统一的微交互） |

> 以上速查是为了让你**快速定位**，不作为独立依据。写代码时以 `DESIGN-apple.md` 原文的 token 名为准（原文件要求"用 `{token.refs}` 引用，绝不内联 hex"）。

---

## 相关文档

- 规格基线：[../00-需求分析与解决方案.md](../00-需求分析与解决方案.md)（§18 是前端设计约定）
- 开工指令：[../开工Prompt.md](../开工Prompt.md)
- 项目入口：[../../README.md](../../README.md) ｜ Agent 指令：[../../AGENTS.md](../../AGENTS.md)
