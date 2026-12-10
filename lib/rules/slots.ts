import { clamp } from "./types";
import type { Slots, SlotKey } from "./types";

export type { Slots, SlotKey };

/**
 * 槽位抽取与提问顺序。
 * 关键约束（老师原话「摒弃问卷生成计划表」）：
 *   1. 一次只问一个，问题像学长在问，不像表单在等；
 *   2. 什么时候停止由代码决定 —— 四槽齐了立刻出表，不允许无限聊；
 *   3. 六轮还没齐，用缺省值补齐并明确标「估」。
 */

export const MAJORS = [
  { code: "0812", name: "计算机科学与技术", keywords: ["计算机", "计科", "软件工程", "软件", "人工智能", "网络工程"] },
  { code: "0854", name: "电子信息", keywords: ["电子信息", "通信", "电子", "集成电路", "微电子", "自动化"] },
  { code: "0802", name: "机械工程", keywords: ["机械", "机电", "车辆", "材料成型"] },
] as const;

export const REGIONS = ["南京", "上海", "杭州", "苏州", "无锡", "合肥", "北京", "武汉", "西安", "成都", "广州"];

const GRADE_CHAR: Record<string, number> = { 一: 1, 二: 2, 三: 3, 四: 4, 五: 5 };

export function emptySlots(): Slots {
  return {};
}

function pickRegion(text: string): string[] | undefined {
  const hits = REGIONS.filter((r) => text.includes(r));
  if (hits.length) return Array.from(new Set(hits));
  if (/不限|都行|无所谓|哪里都|全国/.test(text)) return ["全国"];
  return undefined;
}

function pickMajor(text: string) {
  for (const m of MAJORS) {
    if (m.keywords.some((k) => text.includes(k)) || text.includes(m.code)) {
      return { majorCode: m.code, majorName: m.name };
    }
  }
  return undefined;
}

function pickGrade(text: string): { grade: number; gradeLevel: number } | undefined {
  const m = text.match(/大([一二三四五])/);
  if (m) {
    const level = GRADE_CHAR[m[1]];
    const now = new Date();
    // 9 月之后入学年份 = 今年 - (年级 - 1)，之前同理；MVP 不做精确学期判断
    const enroll = now.getFullYear() - (level - 1);
    return { grade: enroll, gradeLevel: level };
  }
  const y = text.match(/(20\d{2})\s*级/);
  if (y) {
    const enroll = Number(y[1]);
    return { grade: enroll, gradeLevel: clamp(new Date().getFullYear() - enroll + 1, 1, 5) };
  }
  return undefined;
}

function pickGpa(text: string): number | undefined {
  const a = text.match(/(?:绩点|GPA|gpa)\D{0,4}(\d(?:\.\d{1,2})?)/);
  const b = text.match(/(\d\.\d{1,2})\s*(?:的)?\s*(?:绩点|GPA|gpa)/);
  const raw = a?.[1] ?? b?.[1];
  if (!raw) return undefined;
  const v = Number(raw);
  if (v > 0 && v <= 5) return v;
  return undefined;
}

function pickScore(text: string): number | undefined {
  const a = text.match(/(?:估分|能考|大概|预计|初试|目标)\D{0,6}(\d{3})/);
  const b = text.match(/(\d{3})\s*分/);
  const raw = a?.[1] ?? b?.[1];
  if (!raw) return undefined;
  const v = Number(raw);
  if (v >= 200 && v <= 500) return v;
  return undefined;
}

/** 学硕 / 专硕的偏好：说了才记，没说就是不限，不追问 */
function pickDegreePref(text: string): "ACADEMIC" | "PROFESSIONAL" | undefined {
  if (/专硕|专业硕士|专业学位/.test(text)) return "PROFESSIONAL";
  if (/学硕|学术硕士|学术型|读博|搞科研/.test(text)) return "ACADEMIC";
  return undefined;
}

/**
 * 把「专业大类 + 学位偏好」换算成基准库里的方向大类。
 * 库里 0812 只放计算机学硕（081200/083500/083900），0854 只放计算机专硕
 * （085404/085405/085410/085412），所以「想考专硕」必须切到 0854，
 * 否则会拿学硕的线去回答想考专硕的人。
 */
export function resolveFamily(
  majorCode?: string,
  degreePref?: "ACADEMIC" | "PROFESSIONAL",
): string {
  if (!majorCode) return "0812";
  if (majorCode === "0812" && degreePref === "PROFESSIONAL") return "0854";
  return majorCode;
}

/** 学生自己讲的顾虑：只影响措辞，不参与分档与名额计算 */
function pickConcerns(text: string): string[] {
  const hits: string[] = [];
  if (/跨考|转专业|跨专业/.test(text)) hits.push("跨考");
  if (/数学(差|不好|弱|一般|不太行|拉胯)|数一|数二/.test(text)) hits.push("数学基础");
  if (/只想上岸|求稳|稳一点|保底/.test(text)) hits.push("求稳");
  if (/读博|科研|学术/.test(text)) hits.push("读博");
  if (/就业|工作|实习/.test(text)) hits.push("就业");
  if (/调剂/.test(text)) hits.push("接受调剂");
  return hits;
}

/** 从一句话里尽可能抠出槽位；抠不到就保留旧值 */
export function extractSlots(text: string, prev: Slots): Slots {
  const next: Slots = { ...prev };
  const grade = pickGrade(text);
  if (grade) {
    next.grade = grade.grade;
    next.gradeLevel = grade.gradeLevel;
  }
  const major = pickMajor(text);
  if (major) Object.assign(next, major);
  const regions = pickRegion(text);
  if (regions) next.regions = regions;
  const gpa = pickGpa(text);
  if (gpa !== undefined) next.gpa = gpa;
  const score = pickScore(text);
  if (score !== undefined) {
    next.estScore = score;
    next.estScoreEstimated = false;
  }
  const degreePref = pickDegreePref(text);
  if (degreePref) next.degreePref = degreePref;
  const concerns = pickConcerns(text);
  if (concerns.length) {
    next.concerns = Array.from(new Set([...(next.concerns ?? []), ...concerns]));
  }
  return next;
}

export function missingSlot(slots: Slots): SlotKey | null {
  if (!slots.grade) return "grade";
  if (!slots.majorCode) return "major";
  if (!slots.regions?.length) return "regions";
  if (slots.estScore === undefined && slots.gpa === undefined) return "score";
  return null;
}

export function slotsReady(slots: Slots) {
  return missingSlot(slots) === null;
}

/** 缺省值：大一/大三都按大三算，估分按绩点线性映射，全部标「估」 */
export function fillDefaults(slots: Slots): Slots {
  const assumed = [...(slots.assumed ?? [])];
  const next: Slots = { ...slots, assumed };
  if (!next.grade) {
    next.grade = new Date().getFullYear() - 2;
    next.gradeLevel = 3;
    assumed.push("年级按大三处理");
  }
  if (!next.majorCode) {
    next.majorCode = "0812";
    next.majorName = "计算机科学与技术";
    assumed.push("专业按计算机处理");
  }
  if (!next.regions?.length) {
    next.regions = ["南京"];
    assumed.push("地区按南京处理");
  }
  if (next.estScore === undefined) {
    const gpa = next.gpa ?? 3.2;
    next.estScore = Math.round(clamp(285 + (gpa - 3.2) * 55, 250, 400));
    next.estScoreEstimated = true;
    assumed.push(`估分按绩点 ${gpa} 推算为 ${next.estScore}`);
  }
  return next;
}

export type Question = { key: SlotKey; text: string; quickReplies: string[] };

const QUESTIONS: Record<SlotKey, Question> = {
  grade: {
    key: "grade",
    text: "先问你三个问题，够我判断你该冲哪儿。你现在大几？",
    quickReplies: ["大一", "大二", "大三", "大四"],
  },
  major: {
    key: "major",
    text: "记下了。本科什么专业？计算机、电子信息、机械这类都行；有明确的专业代码也可以直接给我。",
    quickReplies: ["计算机", "电子信息", "机械工程"],
  },
  regions: {
    key: "regions",
    text: "想去哪些城市？给一两个就够，比如「南京、上海」。还没想好就说「不限」。",
    quickReplies: ["南京、上海", "南京", "杭州、上海", "不限"],
  },
  score: {
    key: "score",
    text: "最后一个：绩点大概多少（4.0 制）？不想说就给个初试估分，比如「大概 330」。",
    quickReplies: ["绩点 3.2", "绩点 3.5", "大概 320", "大概 350"],
  },
};

export function nextQuestion(slots: Slots): Question | null {
  const key = missingSlot(slots);
  return key ? QUESTIONS[key] : null;
}

export function gradeLabel(slots: Slots) {
  if (slots.gradeLevel) return `大${["一", "二", "三", "四", "五"][slots.gradeLevel - 1] ?? "三"}`;
  if (slots.grade) return `${slots.grade} 级`;
  return "年级未知";
}

export function describeSlots(slots: Slots) {
  const parts = [
    gradeLabel(slots),
    slots.majorName ?? "专业未知",
    slots.regions?.join("、") ?? "地区未知",
    slots.estScore !== undefined
      ? `估分 ${slots.estScore}${slots.estScoreEstimated ? "（估）" : ""}`
      : slots.gpa !== undefined
        ? `绩点 ${slots.gpa}`
        : "分数未知",
  ];
  if (slots.degreePref) parts.push(slots.degreePref === "ACADEMIC" ? "偏学硕" : "偏专硕");
  return parts.join(" · ");
}

/** 开场白：必须是问题，不是功能介绍 */
export function openingLine(): string {
  return QUESTIONS.grade.text;
}

/** 槽位齐了之后的过渡语，确定性文案，不靠模型也不会生硬 */
export function readyLine(slots: Slots, count: number, verifiedCount = 0) {
  const score = slots.estScore ?? 0;
  const est = slots.estScoreEstimated ? "（按绩点估的，后面可以改）" : "";
  const pref =
    slots.degreePref === "ACADEMIC" ? "，先给你排学硕" : slots.degreePref === "PROFESSIONAL" ? "，先给你排专硕" : "";
  const dataNote =
    verifiedCount > 0
      ? `这些是 ${verifiedCount} 条 2026 年官方公示数据，每所都带复试线、单科线和统考名额`
      : "这些是库里的历史数据";
  return `够了。按 ${slots.majorName ?? "你的专业"} · 估分 ${score}${est} · ${
    slots.regions?.join("、") ?? "不限地区"
  } 这个组合，${dataNote}${pref}，按冲 / 稳 / 保排给你，每所都写清楚「要考到多少分、单科不能低于多少」。`;
}
