/**
 * 导出时的「助手叙述」：把条目概括成一段能直接放进材料的书面话。
 *
 * 边界很硬：模型只写**概述与提醒**，绝不改写条目本身（名称 / 单位 / 日期 / 编号 / 材料
 * 全部原样取自上传内容）。模型返回后再过一道事实验证 —— 出现输入里没有的数字，
 * 或者写了并不存在的级别（比如没有国家级却写「国家级奖项」），整段丢弃，回落到规则模板。
 * 宁可读起来平一点，也不让一份交给学校的材料里出现没发生过的事。
 */
import { chat, llmEnabled } from "./llm";
import type { RecordView } from "./records";
import { ruleOverview, statsOf, type ExportNarrative, type ExportStats } from "./records-export";

const LEVEL_WORDS = ["国家级", "省级", "市级", "校级", "院级"];

function allowedDigits(items: RecordView[], stats: ExportStats) {
  const set = new Set<string>();
  const add = (v: number | string) => set.add(String(v));
  add(stats.total);
  add(stats.awards);
  add(stats.penalties);
  stats.byLevel.forEach((l) => add(l.count));
  for (const r of items) {
    if (!r.occurredOn) continue;
    const [y, m, d] = r.occurredOn.split("-");
    [y, m, d, String(Number(m)), String(Number(d)), String(Number(y) % 100)].forEach(add);
  }
  return set;
}

/** 数字必须来自事实；级别词必须确有对应条目 */
export function factsHold(text: string, stats: ExportStats, allowed: Set<string>) {
  for (const tok of text.match(/\d+/g) ?? []) {
    if (!allowed.has(tok)) return false;
  }
  for (const lv of LEVEL_WORDS) {
    if (!text.includes(lv)) continue;
    const hit = stats.byLevel.find((l) => l.level === lv);
    if (!hit || hit.count === 0) return false;
  }
  return true;
}

function factsBlock(items: RecordView[], stats: ExportStats) {
  const levels = stats.byLevel.map((l) => `${l.level} ${l.count} 项`).join("、") || "未填写级别";
  const lines = items.map((r, i) => {
    const meta = [r.level, r.issuer, r.occurredOn, r.certNo ? `编号 ${r.certNo}` : ""]
      .filter(Boolean)
      .join(" · ");
    return `${i + 1}. [${r.kind === "AWARD" ? "奖" : "惩"}] ${r.title}${meta ? `（${meta}）` : ""}`;
  });
  return [
    `共 ${stats.total} 条：获奖与荣誉 ${stats.awards} 项，处分与通报 ${stats.penalties} 项。`,
    `获奖级别分布：${levels}。`,
    stats.span ? `记录时间跨度：${stats.span}。` : "记录未填日期。",
    `附材料条数：${stats.withFiles} / ${stats.total}。`,
    `逐条：`,
    ...lines,
  ].join("\n");
}

function parseJson(raw: string) {
  const cleaned = raw
    .replace(/^```(?:json)?/i, "")
    .replace(/```$/, "")
    .trim();
  const start = cleaned.indexOf("{");
  const end = cleaned.lastIndexOf("}");
  if (start < 0 || end <= start) return null;
  try {
    return JSON.parse(cleaned.slice(start, end + 1)) as {
      overview?: unknown;
      tip?: unknown;
    };
  } catch {
    return null;
  }
}

/**
 * 有 Key 走模型，无 Key / 超时 / 事实校验不过一律走规则模板。
 * 返回值带 `source`，文档页脚据此写明「概述由谁生成」。
 */
export async function composeNarrative(items: RecordView[]): Promise<ExportNarrative> {
  const stats = statsOf(items);
  const fallback: ExportNarrative = {
    overview: ruleOverview(stats),
    tip: null,
    source: "rule",
  };
  if (items.length === 0 || !llmEnabled()) return fallback;

  const raw = await chat(
    [
      {
        role: "system",
        content:
          "你是学业规划助手，负责把学生的奖惩记录整理成一段可直接放进递交材料的书面概述。硬规则：" +
          "1) 只能使用我给出的事实，禁止新增奖项、单位、名次、金额、比例；2) 不得夸大，不用「斩获」「力压」「遥遥领先」这类营销词；" +
          "3) 第三人称、平实公文语气，不用第一人称；4) 出现的数字只能来自我给的事实；5) 不评价学生人品，只陈述记录；" +
          "6) 只输出 JSON：{\"overview\":\"80-140 字概述\",\"tip\":\"不超过 40 字的递交提醒，可为空字符串\"}，不要任何解释与代码块。",
      },
      {
        role: "user",
        content: `事实如下（除此之外没有任何信息，请勿补充）：\n${factsBlock(items, stats)}`,
      },
    ],
    { timeoutMs: 6500, temperature: 0.3, maxTokens: 360 },
  );
  if (!raw) return fallback;

  const parsed = parseJson(raw);
  if (!parsed) return fallback;

  const overview = typeof parsed.overview === "string" ? parsed.overview.trim() : "";
  const tip = typeof parsed.tip === "string" ? parsed.tip.trim() : "";
  if (overview.length < 20 || overview.length > 220) return fallback;
  if (tip.length > 80) return fallback;

  const allowed = allowedDigits(items, stats);
  if (!factsHold(overview, stats, allowed)) return fallback;
  if (tip && !factsHold(tip, stats, allowed)) return fallback;

  return { overview, tip: tip || null, source: "ai" };
}
