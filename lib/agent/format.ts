/**
 * 规划助手的纯函数层：意图判断、数据比对、数字核验、文案组织。
 * 不 import Prisma、不 import React —— 这些函数要能在没有数据库的脚本里单测。
 *
 * 一条硬约束：这里生成的每句话，数字都必须来自传入的数据行。
 * 没有数据就不写结论，宁可说「这项没查到」。
 */

export type Fact = {
  schoolName: string;
  majorName: string;
  year: number;
  retestLine: number | null;
  targetScore: number | null;
  singleLine100: number | null;
  singleLine150: number | null;
  enrollPlan: number | null;
  recommendExempt: number | null;
  admitCount: number | null;
  reexamCount: number | null;
  reexamRatio: number | null;
  exemptShare: number | null;
  admitRatio: number | null;
  verified: boolean;
  sourceName: string | null;
  sourceUrl: string;
};

export type Intent = "COMPARE" | "SCHOOL" | "PLAN" | "RESOURCE" | "PROFILE" | "ADVICE" | "SMALLTALK";

/**
 * 简称表：只用于「猜学生说的是谁」，不参与任何计算。
 * 基准库是固定的 8 所，所以手工维护比引入模糊匹配更准。
 */
const ALIAS: Record<string, string[]> = {
  南京理工大学: ["南理工", "南理"],
  南京邮电大学: ["南邮"],
  南京航空航天大学: ["南航"],
  河海大学: ["河海"],
  南京师范大学: ["南师"],
  南京信息工程大学: ["南信大", "南信"],
  上海大学: ["上大"],
  上海理工大学: ["上理工", "上理"],
};

/** 从一句话里认出学生提到了哪些学校（按在句中出现的顺序） */
export function schoolsIn(text: string, known: string[]): string[] {
  const hits: { name: string; at: number }[] = [];
  for (const name of known) {
    const stripped = name.replace(/(大学|学院)$/, "");
    // 去掉后缀只剩两个字的多半是城市名（上海大学 → 上海），不能拿它当校名匹配，
    // 否则「想去南京、上海」会被认成在问南京师范大学和上海大学。
    const forms = [name, ...(stripped.length >= 3 ? [stripped] : []), ...(ALIAS[name] ?? [])];
    let at = -1;
    for (const f of forms) {
      const i = text.indexOf(f);
      if (i >= 0 && (at < 0 || i < at)) at = i;
    }
    if (at >= 0) hits.push({ name, at });
  }
  return hits.sort((a, b) => a.at - b.at).map((h) => h.name);
}

export function intentOf(text: string, schools: string[]): Intent {
  if (schools.length >= 2) return "COMPARE";
  if (/对比|比较|哪个好|哪个容易|哪个稳|哪所|vs|VS|还是考|选哪/.test(text) && schools.length >= 1) return "COMPARE";
  if (schools.length === 1) {
    if (/资料|真题|题|书|笔记|视频|讲义/.test(text)) return "RESOURCE";
    return "SCHOOL";
  }
  if (/资料|真题|试卷|笔记|视频|讲义|题库|参考书|单词书|网课/.test(text)) return "RESOURCE";
  if (/帮我排|定方向|排个|梯度|冲稳保|能上哪|报哪个|重新排|出个表|定一下/.test(text)) return "PLAN";
  if (/我的信息|档案|我是谁|资料填|我的计划|我之前/.test(text)) return "PROFILE";
  if (/跨考|数学|英语|政治|专业课|时间|来得及|复习|怎么准备|进度|焦虑|坚持|作息|复试|调剂/.test(text))
    return "ADVICE";
  return "SMALLTALK";
}

/** 学硕 / 专硕偏好：只在学生明确说的时候才记 */
export function degreePrefIn(text: string): "ACADEMIC" | "PROFESSIONAL" | null {
  if (/专硕|专业学位/.test(text)) return "PROFESSIONAL";
  if (/学硕|学术型|读博/.test(text)) return "ACADEMIC";
  return null;
}

/** 考试科目代码不是分数，别当成「编造分数」抓出来 */
const EXAM_CODES = new Set([
  "101", "199", "201", "202", "203", "204", "301", "302", "303", "304",
  "311", "333", "396", "397", "408", "431", "432", "448", "497", "498",
]);

/** 回答里出现的「像分数的三位数」（200–500），用于事后核验 */
export function scoreClaims(text: string): number[] {
  const out = new Set<number>();
  for (const m of text.matchAll(/(?<!\d)(\d{3})(?!\d)/g)) {
    const n = Number(m[1]);
    if (n < 200 || n > 500) continue;
    if (EXAM_CODES.has(m[1])) continue;
    out.add(n);
  }
  return Array.from(out);
}

/** 回答里提到、但工具数据里没有的分数。有就说明这段不能被采信。 */
export function unverifiedClaims(text: string, allowed: number[]): number[] {
  const set = new Set(allowed);
  return scoreClaims(text).filter((n) => !set.has(n) && !set.has(n - 1) && !set.has(n + 1));
}

function num(v: number | null | undefined, unit = "") {
  return v == null ? "未公示" : `${v}${unit}`;
}

function pct(v: number | null | undefined) {
  return v == null ? "未公示" : `${Math.round(v * 100)}%`;
}

/**
 * 多所学校的对照。返回的事实行 + 差值 + 一句基于数字的判断。
 * 判断只讲「代价」，不讲「推荐」——选哪所是学生自己的决定。
 */
export function compareFacts(facts: Fact[]) {
  if (facts.length < 2) return null;

  const byLine = [...facts].sort((a, b) => (a.retestLine ?? 9999) - (b.retestLine ?? 9999));
  const factsLines: string[] = [];

  for (const f of facts) {
    const parts = [
      `${f.schoolName}（${f.majorName} · ${f.year}）`,
      `复试线 ${num(f.retestLine)}`,
      `建议按 ${num(f.targetScore)} 分准备`,
      `单科 ${num(f.singleLine100)} / ${num(f.singleLine150)}`,
      `统考 ${num(f.enrollPlan, " 人")}`,
      `推免 ${num(f.recommendExempt, " 人")}（占计划 ${pct(f.exemptShare)}）`,
    ];
    if (f.reexamCount != null && f.admitCount != null) {
      parts.push(`进复试 ${f.reexamCount} 人 / 录 ${f.admitCount} 人`);
    }
    if (f.admitRatio != null) parts.push(`报录比约 ${f.admitRatio} : 1`);
    if (!f.verified) parts.push("数据待核对");
    factsLines.push(`· ${parts.join("｜")}`);
  }

  const deltas: string[] = [];
  const [easy, hard] = [byLine[0], byLine[byLine.length - 1]];
  if (easy.retestLine != null && hard.retestLine != null && easy !== hard) {
    deltas.push(`复试线差 ${Math.abs(hard.retestLine - easy.retestLine)} 分（${easy.schoolName} 更低）`);
  }
  if (easy.targetScore != null && hard.targetScore != null && easy !== hard) {
    deltas.push(`录取水位差 ${Math.abs(hard.targetScore - easy.targetScore)} 分`);
  }
  if (easy.enrollPlan != null && hard.enrollPlan != null && easy !== hard) {
    const d = easy.enrollPlan - hard.enrollPlan;
    deltas.push(
      `统考名额 ${d === 0 ? "相同" : `${Math.abs(d)} 人（${d > 0 ? easy.schoolName : hard.schoolName} 更多）`}`,
    );
  }

  const judgement: string[] = [];
  if (easy.retestLine != null && hard.retestLine != null && easy !== hard) {
    judgement.push(
      `只看复试线，${easy.schoolName} 比 ${hard.schoolName} 低 ${Math.abs(hard.retestLine - easy.retestLine)} 分，入场门槛更低。`,
    );
  }
  if (easy.enrollPlan != null && hard.enrollPlan != null && easy !== hard) {
    const smaller = easy.enrollPlan < hard.enrollPlan ? easy : hard;
    judgement.push(
      `${smaller.schoolName} 统考只招 ${smaller.enrollPlan} 人，名额少意味着一个人的分差就能改变结果，分数线低不等于更容易上。`,
    );
  }
  const highExempt = facts.filter((f) => (f.exemptShare ?? 0) >= 0.4);
  if (highExempt.length) {
    judgement.push(
      `${highExempt.map((f) => `${f.schoolName} 推免占 ${Math.round((f.exemptShare ?? 0) * 100)}%`).join("，")}，统考名额是被压缩过的，别只看总数。`,
    );
  }
  const highReexam = facts.filter((f) => (f.reexamRatio ?? 0) >= 1.35);
  if (highReexam.length) {
    judgement.push(
      `${highReexam
        .map((f) => `${f.schoolName} 复试差额 ${f.reexamRatio} : 1（进复试后约淘汰 ${Math.round(((f.reexamRatio! - 1) / f.reexamRatio!) * 100)}%）`)
        .join("，")}，初试分数要留余量。`,
    );
  }
  const missing = facts.filter((f) => !f.verified || f.retestLine == null);
  if (missing.length) {
    judgement.push(`${missing.map((f) => f.schoolName).join("、")} 有缺项（未公示或未核对），这几项我不敢替你补。`);
  }

  const allowed = facts.flatMap((f) =>
    [f.retestLine, f.targetScore, f.singleLine100, f.singleLine150, f.enrollPlan, f.recommendExempt, f.admitCount, f.reexamCount, f.year].filter(
      (n): n is number => typeof n === "number",
    ),
  );

  return {
    text: [`数据对上了，逐校是这样：`, ...factsLines].join("\n"),
    deltas,
    judgement: judgement.join(""),
    allowed: Array.from(new Set(allowed)),
  };
}

/** 单所学校的「考上的要求」文字 */
export function requirementText(
  f: Fact,
  requirementLines: string[],
  riskNotes: string[],
  advice: string,
) {
  const head = `${f.schoolName} ${f.majorName}（${f.year} 年）`;
  const lines = [head, ...requirementLines.map((l) => `· ${l}`)];
  if (riskNotes.length) lines.push("要注意：", ...riskNotes.map((l) => `· ${l}`));
  lines.push(advice);
  if (!f.verified) lines.push("（这条数据标了「待核对」，以学校研究生院官网为准。）");
  return lines.join("\n");
}

/** 助手每次做完事，给界面一行可看的「它做了什么」 */
export function traceLine(trace: string[]) {
  if (!trace.length) return "";
  return `本轮：${trace.join(" → ")}`;
}
