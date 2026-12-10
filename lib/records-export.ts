/**
 * 奖惩一览的导出排版。
 *
 * 纯函数：不碰 prisma、不读 headers，输入是已经查好的数据 ——
 * 这样排版结果能在脚本里直接断言，不用起服务，也不会因为「页面能看、导出崩了」这种
 * 两套实现走偏。事实（名称 / 单位 / 日期 / 编号 / 材料）一律原样取自上传内容，
 * 助手只负责「怎么排、怎么概括」，不改写条目本身。
 */
import { formatDay, formatSize, type RecordView } from "./records";

export type ExportProfile = {
  name: string;
  school: string | null;
  major: string | null;
  grade: string | null;
  phone: string | null;
};

export type NarrativeSource = "rule" | "ai";

export type ExportNarrative = {
  overview: string;
  /** 递交前的一句提醒，可空 */
  tip: string | null;
  source: NarrativeSource;
};

export type ExportStats = {
  total: number;
  awards: number;
  penalties: number;
  byLevel: { level: string; count: number }[];
  /** 附了材料的条数（这些才是能被查验的） */
  withFiles: number;
  /** 如 2024 年 9 月—2025 年 11 月，全无日期时为 null */
  span: string | null;
};

export type ExportModel = {
  profile: ExportProfile;
  awards: RecordView[];
  penalties: RecordView[];
  stats: ExportStats;
  overview: string;
  tip: string | null;
  narrativeSource: NarrativeSource;
  /** 2026-12-10 17:30 */
  generatedAt: string;
  /** 站点根，用于把材料链接拼成可点的绝对地址 */
  origin: string;
  /** 下载时的文件名主干，如 奖惩一览-张三-20261210 */
  fileBase: string;
};

/** 级别从高到低，概览里「最高级别」按这个顺序取 */
export const LEVEL_ORDER = ["国家级", "省级", "市级", "校级", "院级", "其他"];

export function statsOf(items: RecordView[]): ExportStats {
  const awards = items.filter((r) => r.kind === "AWARD");
  const penalties = items.filter((r) => r.kind !== "AWARD");
  const counts = new Map<string, number>();
  for (const r of awards) {
    const lv = r.level?.trim() || "未填级别";
    counts.set(lv, (counts.get(lv) ?? 0) + 1);
  }
  const byLevel = [...counts.entries()]
    .map(([level, count]) => ({ level, count }))
    .sort((a, b) => {
      const ia = LEVEL_ORDER.indexOf(a.level);
      const ib = LEVEL_ORDER.indexOf(b.level);
      // 未填级别的排最后，其次按项数从多到少
      return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib) || b.count - a.count;
    });

  const days = items.map((r) => r.occurredOn).filter((d): d is string => Boolean(d)).sort();
  const span = days.length
    ? days[0] === days[days.length - 1]
      ? ym(days[0])
      : `${ym(days[0])}—${ym(days[days.length - 1])}`
    : null;

  return {
    total: items.length,
    awards: awards.length,
    penalties: penalties.length,
    byLevel,
    withFiles: items.filter((r) => r.files.length > 0).length,
    span,
  };
}

function ym(iso: string) {
  const [y, m] = iso.split("-");
  return `${y} 年 ${Number(m)} 月`;
}

/**
 * 规则概览。没有模型 Key、模型超时、模型胡说八道时都用这段 ——
 * 它只做加减法，不会写出「斩获国家级特等奖」这种没发生过的事。
 */
export function ruleOverview(stats: ExportStats): string {
  if (stats.total === 0) return "还没有录入奖惩记录。";

  const parts: string[] = [];
  parts.push(
    `本表共 ${stats.total} 条：获奖与荣誉 ${stats.awards} 项，处分与通报 ${stats.penalties} 项。`,
  );
  if (stats.awards > 0) {
    const top = stats.byLevel.filter((l) => l.level !== "未填级别").slice(0, 2);
    parts.push(
      top.length
        ? `获奖以${top.map((t) => `${t.level} ${t.count} 项`).join("、")}为主。`
        : "获奖记录未填写级别。",
    );
  }
  if (stats.span) parts.push(`记录时间跨度 ${stats.span}。`);
  parts.push(
    stats.withFiles === stats.total
      ? `每条均附证书或公示材料，可点链接查验。`
      : `${stats.withFiles} 条附有材料，其余 ${stats.total - stats.withFiles} 条暂无材料。`,
  );
  return parts.join("");
}

function pad(n: number) {
  return String(n).padStart(2, "0");
}

export function stamp(d: Date) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function dayStamp(d: Date) {
  return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}`;
}

export function buildExportModel(opts: {
  profile: ExportProfile;
  items: RecordView[];
  narrative: ExportNarrative;
  origin: string;
  now?: Date;
}): ExportModel {
  const now = opts.now ?? new Date();
  const stats = statsOf(opts.items);
  return {
    profile: opts.profile,
    // 分区内部同样按日期倒序：同一天录入的，后传的排前面
    awards: opts.items.filter((r) => r.kind === "AWARD"),
    penalties: opts.items.filter((r) => r.kind !== "AWARD"),
    stats,
    overview: opts.narrative.overview,
    tip: opts.narrative.tip,
    narrativeSource: opts.narrative.source,
    generatedAt: stamp(now),
    origin: opts.origin.replace(/\/+$/, ""),
    fileBase: `奖惩一览-${opts.profile.name || "同学"}-${dayStamp(now)}`,
  };
}

// ---------------------------------------------------------------------------
// HTML（A4 打印版）
// ---------------------------------------------------------------------------

function esc(s: string | null | undefined) {
  return String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function fileLinks(r: RecordView, origin: string) {
  return r.files
    .map((f, i) => {
      const href = `${origin}${f.url}`;
      return `<div class="file">
        <a href="${esc(href)}" target="_blank" rel="noreferrer">材料 ${i + 1} · ${esc(f.fileName)}（${formatSize(f.size)}）</a>
        <span class="url">${esc(href)}</span>
      </div>`;
    })
    .join("");
}

function entryHtml(r: RecordView, idx: number, origin: string) {
  const meta = [
    r.level ? `级别：${r.level}` : "",
    r.issuer ? `单位：${r.issuer}` : "",
    r.occurredOn ? `时间：${formatDay(r.occurredOn)}` : "",
    r.certNo ? `编号：${r.certNo}` : "",
  ]
    .filter(Boolean)
    .join(" ｜ ");

  return `<div class="entry">
    <div class="entry-head">
      <span class="no">${idx}</span>
      <span class="name">${esc(r.title)}</span>
      <span class="tag">本人上传 · 待回访核验</span>
    </div>
    ${meta ? `<div class="meta">${esc(meta)}</div>` : ""}
    ${r.summary ? `<div class="note">${esc(r.summary)}</div>` : ""}
    ${
      r.files.length
        ? `<div class="files">${fileLinks(r, origin)}</div>`
        : `<div class="note">（本条未附材料，未经材料核验）</div>`
    }
  </div>`;
}

function sectionHtml(title: string, list: RecordView[], origin: string) {
  if (list.length === 0) {
    return `<section class="sec">
      <h2>${esc(title)}</h2>
      <p class="empty">无。</p>
    </section>`;
  }
  return `<section class="sec">
    <h2>${esc(title)}<span class="count">${list.length} 条</span></h2>
    ${list.map((r, i) => entryHtml(r, i + 1, origin)).join("")}
  </section>`;
}

/**
 * 生成一份可直接打印的文档：`@page` 定死 A4 版心，条目 `break-inside: avoid`，
 * 工具栏走 `@media print { display:none }`。浏览器「打印 → 另存为 PDF」即可交付，
 * 不依赖任何 PDF 库（Serverless 里装 wkhtmltopdf / puppeteer 太重，也跑不动）。
 */
export function renderExportHtml(model: ExportModel, opts: { autoPrint?: boolean } = {}) {
  const p = model.profile;
  const infoRows: [string, string][] = [
    ["姓名", p.name || "未填"],
    ["学校", p.school || "未填"],
    ["年级", p.grade || "未填"],
    ["专业", p.major || "未填"],
    ["联系方式", p.phone || "未填"],
    ["导出时间", model.generatedAt],
  ];

  const levels = model.stats.byLevel.length
    ? model.stats.byLevel.map((l) => `${l.level} ${l.count}`).join(" · ")
    : "—";

  return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>${esc(model.fileBase)}</title>
<style>
  :root { --ink:#1b1b1b; --ink-2:#4a4a4a; --ink-3:#7a7a7a; --line:#d6d6d2; --brand:#2f6b4f; }
  * { box-sizing: border-box; }
  html { background:#f2f2ef; }
  body {
    margin:0; padding:24px 16px 48px;
    font-family:"Songti SC","Source Han Serif SC","SimSun",serif;
    color:var(--ink); font-size:12.5pt; line-height:1.85;
    -webkit-font-smoothing:antialiased;
  }
  .sheet {
    max-width:780px; margin:0 auto; background:#fff;
    padding:36px 44px 40px; border:1px solid var(--line);
    box-shadow:0 2px 14px rgba(0,0,0,.06);
  }
  .bar {
    max-width:780px; margin:0 auto 14px; display:flex; gap:8px; flex-wrap:wrap; align-items:center;
    font-family:"PingFang SC","Microsoft YaHei",sans-serif; font-size:13px;
  }
  .bar a, .bar button {
    display:inline-flex; align-items:center; gap:6px;
    padding:7px 13px; border-radius:8px; border:1px solid var(--line);
    background:#fff; color:var(--ink); text-decoration:none; cursor:pointer;
    font:inherit; font-size:13px;
  }
  .bar .primary { background:var(--brand); border-color:var(--brand); color:#fff; }
  .bar .hint { color:var(--ink-3); }
  h1 {
    font-family:"Heiti SC","Source Han Sans SC","SimHei",sans-serif;
    font-size:21pt; font-weight:600; letter-spacing:3px; text-align:center;
    margin:0 0 6px;
  }
  .sub { text-align:center; color:var(--ink-3); font-size:10.5pt; margin:0 0 22px; font-family:"PingFang SC","Microsoft YaHei",sans-serif; }
  .block-title {
    font-family:"Heiti SC","SimHei",sans-serif; font-size:11pt; letter-spacing:1px;
    border-bottom:1px solid var(--ink); padding-bottom:5px; margin:0 0 12px;
  }
  table.info { width:100%; border-collapse:collapse; margin-bottom:22px; font-size:11.5pt; }
  table.info td { border:1px solid var(--line); padding:6px 10px; vertical-align:top; }
  table.info td.k { width:88px; background:#fafaf7; color:var(--ink-2); white-space:nowrap; }
  .overview { border-left:3px solid var(--brand); background:#f7faf7; padding:10px 14px; margin:0 0 10px; }
  .tip { color:var(--ink-2); font-size:10.5pt; margin:0 0 22px; }
  .sec { margin:0 0 20px; }
  .sec h2 {
    font-family:"Heiti SC","SimHei",sans-serif; font-size:13pt; margin:0 0 10px;
    border-left:4px solid var(--ink); padding-left:9px;
  }
  .sec h2 .count { font-size:9.5pt; font-weight:400; color:var(--ink-3); margin-left:8px; font-family:"PingFang SC",sans-serif; }
  .entry { border-bottom:1px dashed var(--line); padding:9px 0 11px; break-inside:avoid; page-break-inside:avoid; }
  .entry:first-of-type { border-top:1px solid var(--line); }
  .entry-head { display:flex; gap:8px; align-items:baseline; flex-wrap:wrap; }
  .no {
    min-width:20px; height:20px; line-height:20px; text-align:center;
    border:1px solid var(--ink-2); border-radius:50%; font-size:9pt;
    font-family:"PingFang SC",sans-serif; color:var(--ink-2); flex:none;
  }
  .name { font-weight:600; font-size:12.5pt; }
  .tag {
    font-family:"PingFang SC","Microsoft YaHei",sans-serif; font-size:8.5pt;
    color:#8a5a00; background:#fff5e0; border:1px solid #f0d79a; border-radius:4px; padding:0 5px;
  }
  .meta { color:var(--ink-2); font-size:10.5pt; margin-top:3px; }
  .note { color:var(--ink-2); font-size:10.5pt; margin-top:2px; }
  .files { margin-top:5px; font-family:"PingFang SC","Microsoft YaHei",sans-serif; font-size:9.5pt; }
  .file a { color:#1a5f8a; text-decoration:none; }
  .file .url { display:block; color:var(--ink-3); font-size:8pt; word-break:break-all; margin:1px 0 4px 14px; }
  .empty { color:var(--ink-3); font-size:10.5pt; margin:0; }
  footer { margin-top:26px; border-top:1px solid var(--ink); padding-top:9px; font-size:9.5pt; color:var(--ink-3); line-height:1.75; font-family:"PingFang SC","Microsoft YaHei",sans-serif; }
  footer b { color:var(--ink-2); font-weight:600; }
  @media print {
    html, body { background:#fff; }
    body { padding:0; font-size:11.5pt; }
    .bar { display:none !important; }
    .sheet { max-width:none; border:0; box-shadow:none; padding:0; }
    a { color:inherit; text-decoration:none; }
  }
  @page { size:A4; margin:18mm 16mm; }
  @media (max-width:620px) {
    body { padding:10px 10px 30px; font-size:12pt; }
    .sheet { padding:20px 16px 24px; }
    h1 { font-size:17pt; letter-spacing:1px; }
    table.info td.k { width:70px; }
    .entry-head { gap:6px; }
  }
</style>
</head>
<body>
  <div class="bar">
    ${opts.autoPrint ? "" : `<button class="primary" onclick="window.print()">打印 / 存为 PDF</button>`}
    <a href="/api/records/export?format=md&amp;download=1">下载 Markdown</a>
    <a href="/api/records/export?format=html&amp;download=1">下载 HTML</a>
    <span class="hint">打印时选「另存为 PDF」，页边距用默认即可</span>
  </div>

  <div class="sheet">
    <h1>奖惩情况一览</h1>
    <p class="sub">学业规划助手 · 自动排版 · ${esc(model.generatedAt)}</p>

    <table class="info">
      ${infoRows
        .map(
          ([k, v]) => `<tr><td class="k">${esc(k)}</td><td>${esc(v)}</td></tr>`,
        )
        .join("")}
    </table>

    <div class="block-title">概　览</div>
    <p class="overview">${esc(model.overview)}</p>
    <p class="tip">
      共 ${model.stats.total} 条（奖 ${model.stats.awards} · 惩 ${model.stats.penalties}），级别分布：${esc(levels)}。
      ${model.narrativeSource === "ai" ? "概述由助手根据下列条目生成，事实以条目原文为准。" : "概述由规则按条目统计生成，未启用助手润色。"}
    </p>
    ${model.tip ? `<p class="tip">递交提醒：${esc(model.tip)}</p>` : ""}

    ${sectionHtml("一、获奖与荣誉", model.awards, model.origin)}
    ${sectionHtml("二、处分与通报", model.penalties, model.origin)}

    <footer>
      <b>关于可信度：</b>本表条目由学生本人上传，系统只做「材料是否齐全、格式是否合规」的检查，
      尚未回访颁奖单位或学校学工部门，因此每条统一标注「本人上传 · 待回访核验」，不等同于已核实。
      材料链接为随机地址，不含学号与姓名，点开即为原始扫描件。<br>
      <b>关于用途：</b>本文件含联系方式，仅用于本人向学校或用人单位提交材料，请勿公开发布。
      导出后可自行删改联系方式一栏。<br>
      <b>生成信息：</b>${esc(model.generatedAt)} · 学业规划助手 · 共 ${model.stats.total} 条记录。
    </footer>
  </div>
  ${
    opts.autoPrint
      ? `<script>window.addEventListener("load",function(){setTimeout(function(){window.print()},450)});</script>`
      : ""
  }
</body>
</html>`;
}

// ---------------------------------------------------------------------------
// Markdown
// ---------------------------------------------------------------------------

function mdLinks(r: RecordView, origin: string) {
  return r.files
    .map((f, i) => `   - 材料 ${i + 1}：[${f.fileName}（${formatSize(f.size)}）](${origin}${f.url})`)
    .join("\n");
}

function mdEntry(r: RecordView, idx: number, origin: string) {
  const meta = [
    r.level,
    r.issuer,
    r.occurredOn ? formatDay(r.occurredOn) : "",
    r.certNo ? `编号 ${r.certNo}` : "",
  ]
    .filter(Boolean)
    .join(" · ");
  return [
    `${idx}. **${r.title}**`,
    meta ? `   - ${meta}` : "",
    r.summary ? `   - ${r.summary}` : "",
    `   - 标注：本人上传 · 待回访核验`,
    r.files.length ? mdLinks(r, origin) : "   - 未附材料",
  ]
    .filter(Boolean)
    .join("\n");
}

/**
 * Markdown 版：给需要继续编辑的人（放进 Word、发给老师改）留一份纯文本，
 * 表格结构能被 Word / 语雀 / Notion 直接识别。
 */
export function renderExportMarkdown(model: ExportModel) {
  const p = model.profile;
  const lines: string[] = [];
  lines.push(`# 奖惩情况一览`, "");
  lines.push(`> 学业规划助手 · 自动排版 · ${model.generatedAt}`, "");
  lines.push(`| 项目 | 内容 |`, `| --- | --- |`);
  lines.push(`| 姓名 | ${p.name || "未填"} |`);
  lines.push(`| 学校 | ${p.school || "未填"} |`);
  lines.push(`| 年级 | ${p.grade || "未填"} |`);
  lines.push(`| 专业 | ${p.major || "未填"} |`);
  lines.push(`| 联系方式 | ${p.phone || "未填"} |`);
  lines.push(`| 导出时间 | ${model.generatedAt} |`, "");
  lines.push(`## 概览`, "", model.overview, "");
  lines.push(
    `共 ${model.stats.total} 条（奖 ${model.stats.awards} · 惩 ${model.stats.penalties}）。` +
      (model.narrativeSource === "ai"
        ? "概述由助手根据下列条目生成，事实以条目原文为准。"
        : "概述由规则按条目统计生成，未启用助手润色。"),
    "",
  );
  if (model.tip) lines.push(`递交提醒：${model.tip}`, "");

  lines.push(`## 一、获奖与荣誉`, "");
  lines.push(
    model.awards.length
      ? model.awards.map((r, i) => mdEntry(r, i + 1, model.origin)).join("\n\n")
      : "无。",
    "",
  );
  lines.push(`## 二、处分与通报`, "");
  lines.push(
    model.penalties.length
      ? model.penalties.map((r, i) => mdEntry(r, i + 1, model.origin)).join("\n\n")
      : "无。",
    "",
  );

  lines.push(`---`, "");
  lines.push(
    `本表条目由学生本人上传，系统只检查材料是否齐全，未回访颁奖单位，统一标注「本人上传 · 待回访核验」。`,
    `本文件含联系方式，仅用于本人提交材料，请勿公开发布。`,
    "",
  );
  return lines.join("\n");
}
