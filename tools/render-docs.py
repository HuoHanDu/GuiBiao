#!/usr/bin/env python
# -*- coding: utf-8 -*-
"""把 docs/ 下的 Markdown 渲染成一个静态文档站（docs/site/）。

用法：
    python tools/render-docs.py

为什么不用 Vite/React 渲染文档：文档站是"给人看的静态产物"，
不需要进前端构建、不需要依赖、也不能影响 `pnpm test` / `pnpm tauri build`。
只用 Python 标准库 + `markdown`（本机 Anaconda 已装 3.10）。

生成物：
    docs/site/index.html          封面（文档清单）
    docs/site/<slug>.html         每份文档一页（左侧栏：文档列表 + 本页目录）
    docs/site/site.css            样式（手写，不由本脚本生成）
"""

from __future__ import annotations

import html
import re
import sys
from pathlib import Path

import markdown

ROOT = Path(__file__).resolve().parents[1]
SITE = ROOT / "docs" / "site"

# (源文件, slug, 编号, 副标题, 状态, 封面一句话)
PAGES = [
    dict(
        src="docs/20-架构地图.md",
        slug="architecture",
        nav="架构地图",
        no="DOC-20",
        kicker="圭表 GuiBiao · 读图手册",
        sub="分层、模块职责、五条时序、状态归属，以及「改一处会牵动哪里」。",
        status="现行",
        blurb="五层图 + 模块职责表 + 启动/取数/落库/采集/布局五条时序。",
    ),
    dict(
        src="docs/31-外壳视觉方案-v2.md",
        slug="visual-v2",
        nav="外壳视觉 v2",
        no="DOC-31",
        kicker="圭表 GuiBiao · 视觉方案",
        sub="参考 Notion 的纸面／白卡／单一蓝／12px 倒角，给外壳一套可落地的 token 与组件规格。",
        status="已落地（V0+V1）",
        blurb="标签栏静止隐藏、悬停滑出；抽屉点页签才开、可拖拽换边。附可交互原型。",
    ),
    dict(
        src="docs/32-Daozai功能清单与取舍.md",
        slug="daozai-features",
        nav="岛仔功能取舍",
        no="DOC-32",
        kicker="圭表 GuiBiao · 产品取舍",
        sub="把岛仔 20 项能力逐条摊开，对照圭表定位判断加不加、什么时候加。",
        status="提案",
        blurb="哪些照搬、哪些只借能力、哪些明确不要；附落地顺序与三条优先项。",
    ),
    dict(
        src="docs/adr/0004-扩展机制-先卡片模板-不造插件系统.md",
        slug="adr-0004",
        nav="扩展机制",
        no="ADR-0004",
        kicker="圭表 GuiBiao · 架构决策",
        sub="扩展只有两种合法形态：卡片模板导入/导出、默认关闭的可选内核模块。",
        status="已采纳",
        blurb="为什么不做插件运行时与扩展市场；导入为什么一律生成新 id 且只认已知类型。",
    ),
    dict(
        src="docs/adr/0003-外壳形态与视觉方向.md",
        slug="adr-0003",
        nav="外壳形态与视觉",
        no="ADR-0003",
        kicker="圭表 GuiBiao · 架构决策",
        sub="边缘抽屉 / 标签栏两档 / 视觉方向，含验收与回退。",
        status="提案",
        blurb="右上角为什么不能用；窗口藏到屏幕外为什么能省掉三座山；44px 该不该退休。",
    ),
    dict(
        src="docs/adr/0002-形态融合-从Daozai的岛到圭表的可定制岛.md",
        slug="adr-0002",
        nav="岛形态融合",
        no="ADR-0002",
        kicker="圭表 GuiBiao · 架构决策",
        sub="Daozai 形态拆解、与圭表的差距、A/B/C 三方案、四阶段路线。",
        status="提案",
        blurb="能不能同时拥有「扫一眼」与「深度操作」，以及为此要放弃什么。",
    ),
    dict(
        src="docs/evidence/island/01-daozai-form.md",
        slug="ev-daozai-form",
        nav="Daozai 形态清单",
        no="EV-01",
        kicker="圭表 GuiBiao · 取证附件",
        sub="岛仔 Daozai 的形态清单（每条结论带文件:行号）。",
        status="证据",
        blurb="空间/时间/信息层级/页面模型/降级/视觉/工程取舍，七个维度。",
    ),
    dict(
        src="docs/evidence/island/02-guibiao-state.md",
        slug="ev-guibiao-state",
        nav="圭表现状取证",
        no="EV-02",
        kicker="圭表 GuiBiao · 取证附件",
        sub="圭表现状取证：窗口、卡片契约、布局、状态栏、采集器、令牌。",
        status="证据",
        blurb="每条都是「现状 → 出处 → 结论（已有/半有/没有/冲突）」。",
    ),
    dict(
        src="docs/evidence/island/03-tauri-windows.md",
        slug="ev-tauri-windows",
        nav="Tauri 能力核查",
        no="EV-03",
        kicker="圭表 GuiBiao · 取证附件",
        sub="Tauri 2.12.4 / Windows 上实现「岛形态」的能力核查。",
        status="证据",
        blurb="多窗口、透明置顶、点击穿透、工作区、焦点、特效、令牌分域。",
    ),
]

SLUG_BY_STEM = {
    Path(p["src"]).stem: p["slug"] for p in PAGES
}

EXT = ["extra", "toc", "sane_lists"]
TOC_CONFIG = {"permalink": False, "toc_depth": "2-3", "slugify": lambda v, s: _slug(v, s)}


def _slug(value: str, separator: str) -> str:
    """给中文标题生成稳定 id：保留汉字与字母数字，其余折成连字符。"""
    value = re.sub(r"`", "", value)
    value = re.sub(r"[^\w\u4e00-\u9fff\- ]+", "", value)
    value = re.sub(r"\s+", separator, value.strip().lower())
    return value or "section"


def strip_first_h1(text: str) -> tuple[str, str]:
    """去掉 Markdown 首个 H1（页面头自己会渲染），返回 (正文, 标题)。"""
    m = re.match(r"^#\s+(.+?)\s*$", text, re.MULTILINE)
    if not m:
        return text, "未命名文档"
    title = m.group(1).strip()
    rest = text[m.end():].lstrip("\n")
    return rest, title


def convert_body(raw: str) -> str:
    md = markdown.Markdown(extensions=EXT, extension_configs={"toc": TOC_CONFIG})
    return md.convert(raw)


def wrap_tables(body: str) -> str:
    body = body.replace("<table>", '<div class="table-wrap"><table>')
    body = body.replace("</table>", "</table></div>")
    return body


def wrap_diagrams(body: str) -> str:
    """无语言标注的代码块＝ASCII 图，套一个带标签的 figure。"""

    def repl(m: re.Match) -> str:
        inner = m.group(1)
        return (
            '<figure class="diagram">'
            '<span class="diagram__label">图 / diagram</span>'
            f"<pre><code>{inner}</code></pre>"
            "</figure>"
        )

    return re.sub(r"<pre><code>(.*?)</code></pre>", repl, body, flags=re.S)


def annotate_quotes(body: str) -> str:
    return body.replace("<blockquote>", '<blockquote class="note">')


def rewrite_links(body: str) -> str:
    def repl(m: re.Match) -> str:
        href, frag = m.group(1), m.group(2) or ""
        stem = Path(href).stem
        slug = SLUG_BY_STEM.get(stem)
        if slug is None:
            return f'href="{href}{frag}"'
        return f'href="{slug}.html{frag}"'

    body = re.sub(r'href="([^"]+?)\.md(#[\w\-\u4e00-\u9fff]*)?(?=")', repl, body)
    body = re.sub(
        r'<a href="(https?://[^"]+)"',
        r'<a href="\1" target="_blank" rel="noreferrer"',
        body,
    )
    return body


def toc_html(md: markdown.Markdown) -> str:
    toc = getattr(md, "toc", "")
    if not toc:
        return ""
    inner = re.sub(r'^<div class="toc">\s*', "", toc)
    inner = re.sub(r"\s*</div>\s*$", "", inner)
    return f'<nav class="toc" aria-label="本页目录">{inner}</nav>'


def page_shell(*, title: str, body: str, toc: str, meta: dict, current: str) -> str:
    docs = "\n".join(
        f'<li><a href="{p["slug"]}.html"'
        + (' aria-current="page"' if p["slug"] == current else "")
        + f'><span class="no">{p["no"]}</span><span>{html.escape(p["nav"] if "nav" in p else p["slug"])}</span></a></li>'
        for p in PAGES
    )
    seal = "圭"
    return f"""<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>{html.escape(title)} · 圭表文档</title>
<link rel="stylesheet" href="site.css" />
</head>
<body>
<div class="shell">
  <aside class="side">
    <div class="brand"><span class="seal">{seal}</span><span class="brand__text">GuiBiao / Docs</span></div>
    <div class="side__label">文档</div>
    <ul class="docs">
      {docs}
    </ul>
    <div class="side__label">本页目录</div>
    {toc or '<p class="brand__text">（无）</p>'}
    <div class="side__foot"><button class="theme" id="theme" type="button">明 / 暗</button></div>
  </aside>
  <main class="main"><div class="wrap">
    <header class="doc-head">
      <div class="doc-kicker">{html.escape(meta["kicker"])}</div>
      <h1>{html.escape(title)}</h1>
      <p class="doc-sub">{html.escape(meta["sub"])}</p>
      <dl class="doc-meta">
        <div><dt>编号</dt><dd>{html.escape(meta["no"])}</dd></div>
        <div><dt>状态</dt><dd>{html.escape(meta["status"])}</dd></div>
        <div><dt>来源</dt><dd>{html.escape(meta["src"])}</dd></div>
      </dl>
      <span class="doc-seal" aria-hidden="true">{seal}</span>
    </header>
    <div class="statusbar" data-status="{"proposal" if meta["status"] == "提案" else "ok"}">
      <span class="dot" aria-hidden="true"></span>
      <span>{html.escape(meta["status"])} · 只读渲染 · 源文件以仓库为准</span>
    </div>
    <article class="doc">
{body}
    </article>
  </div></main>
</div>
<script>
(function () {{
  var KEY = 'gb-doc-theme';
  var root = document.documentElement;
  var saved = null;
  try {{ saved = localStorage.getItem(KEY); }} catch (e) {{}}
  if (saved === 'light' || saved === 'dark') root.setAttribute('data-theme', saved);
  var btn = document.getElementById('theme');
  if (btn) btn.addEventListener('click', function () {{
    var now = root.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
    root.setAttribute('data-theme', now);
    try {{ localStorage.setItem(KEY, now); }} catch (e) {{}}
  }});
  var links = Array.prototype.slice.call(document.querySelectorAll('.toc a'));
  var map = {{}};
  links.forEach(function (a) {{
    var id = decodeURIComponent((a.getAttribute('href') || '').replace(/^#/, ''));
    if (id) map[id] = a;
  }});
  var heads = Object.keys(map).map(function (id) {{ return document.getElementById(id); }}).filter(Boolean);
  if (!('IntersectionObserver' in window) || heads.length === 0) return;
  var io = new IntersectionObserver(function (entries) {{
    entries.forEach(function (en) {{
      if (!en.isIntersecting) return;
      links.forEach(function (a) {{ a.classList.remove('is-active'); }});
      var a = map[en.target.id];
      if (a) a.classList.add('is-active');
    }});
  }}, {{ rootMargin: '0px 0px -75% 0px', threshold: 0 }});
  heads.forEach(function (h) {{ io.observe(h); }});
}})();
</script>
</body>
</html>
"""


def index_html() -> str:
    cards = "\n".join(
        f"""<a class="card" href="{p["slug"]}.html">
  <span class="card__no">{p["no"]} · {p["status"]}</span>
  <span class="card__title">{html.escape(p["nav"])}</span>
  <span class="card__desc">{html.escape(p["blurb"])}</span>
  <span class="card__go">打开 →</span>
</a>"""
        for p in PAGES
    )
    return f"""<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>圭表 · 设计文档</title>
<link rel="stylesheet" href="site.css" />
</head>
<body>
<main class="cover">
  <div class="cover__kicker">GuiBiao · Design Notes / 2026-11</div>
  <h1>把「看」和「改」<br />分成两种姿势。</h1>
  <p class="cover__lede">
    圭表是一个只服务一个人的本地优先工作台。这里放三类文字：<strong>架构地图</strong>（程序怎么运转）、
    <strong>架构决策</strong>（为什么改、放弃什么）、<strong>取证附件</strong>（每条结论的出处）。
    所有页面由 <code>tools/render-docs.py</code> 从 Markdown 生成，源文件以仓库为准。
  </p>
  <hr class="cover__rule" />
  <div class="cover__grid">
{cards}
<a class="card" href="mockup.html">
  <span class="card__no">PROTO · 可交互</span>
  <span class="card__title">外壳视觉原型</span>
  <span class="card__desc">纸底＋白卡＋12px 倒角；鼠标到格子顶部看标签栏滑出，到屏幕右缘点页签开抽屉。</span>
  <span class="card__go">打开 →</span>
</a>
  </div>
  <div class="cover__foot">圭表 GuiBiao · 文档站 · 由 tools/render-docs.py 从 Markdown 生成</div>
</main>
</body>
</html>
"""


def main() -> int:
    SITE.mkdir(parents=True, exist_ok=True)
    missing = [p["src"] for p in PAGES if not (ROOT / p["src"]).exists()]
    if missing:
        print("[render-docs] missing sources:")
        for m in missing:
            print("  -", m)
        return 1

    for p in PAGES:
        raw = (ROOT / p["src"]).read_text(encoding="utf-8")
        body_raw, title = strip_first_h1(raw)
        md = markdown.Markdown(
            extensions=EXT, extension_configs={"toc": TOC_CONFIG}
        )
        body = md.convert(body_raw)
        body = wrap_tables(body)
        body = wrap_diagrams(body)
        body = annotate_quotes(body)
        body = rewrite_links(body)
        out = page_shell(
            title=title,
            body=body,
            toc=toc_html(md),
            meta=dict(
                kicker=p["kicker"],
                title=p["nav"],
                sub=p["sub"],
                no=p["no"],
                status=p["status"],
                src=p["src"],
            ),
            current=p["slug"],
        )
        (SITE / f"{p['slug']}.html").write_text(out, encoding="utf-8")
        print(f"[render-docs] {p['slug']}.html  <- {p['src']}  ({len(out)//1024} KiB)")

    (SITE / "index.html").write_text(index_html(), encoding="utf-8")
    print("[render-docs] index.html")
    return 0


if __name__ == "__main__":
    sys.exit(main())
