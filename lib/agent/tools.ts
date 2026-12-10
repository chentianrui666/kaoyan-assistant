/**
 * 规划助手能用的「手」。
 *
 * 设计原则：
 *   1. 每个工具只做一件可核实的事，返回结构化数据 + 一行中文标签（界面拿它显示「它做了什么」）；
 *   2. 工具的返回值就是模型能引用的全部事实，模型不许在工具之外编分数；
 *   3. 所有分数线、名额、单科线都来自 benchmarks 表 —— 规则层算分，模型只负责挑和讲。
 */

import { prisma } from "../db";
import type { ToolDef } from "../llm";
import {
  requirementForRow,
} from "../rules/plan";
import type { PlanResult, Tier } from "../rules/types";
import { computeAndSavePlan } from "../plan-service";
import { retrieve } from "../retrieval";
import { compareFacts, requirementText, type Fact } from "./format";
import type { BenchmarkRow } from "../rules/types";

/** 库里只有这三个方向大类，模型传别的直接拒 */
const FAMILIES = ["0812", "0854", "0802"] as const;
export type Family = (typeof FAMILIES)[number];

const FAMILY_NAME: Record<Family, string> = {
  "0812": "计算机（学硕方向）",
  "0854": "电子信息 / 计算机专硕",
  "0802": "机械工程",
};

export type ToolCtx = { studentId: string };

export type ToolRun = {
  name: string;
  label: string;
  ok: boolean;
  data: unknown;
};

export const AGENT_TOOLS: ToolDef[] = [
  {
    type: "function",
    function: {
      name: "read_profile",
      description:
        "读当前学生已经留下的信息（年级、专业、地区、估分、上次排的梯度表）。当你不确定他之前说过什么时先调这个，不要重复问已经有的信息。",
      parameters: { type: "object", properties: {}, required: [] },
    },
  },
  {
    type: "function",
    function: {
      name: "query_benchmarks",
      description:
        "查院校库 2026 年公示数据（复试线、单科线、统考名额、推免人数、进复试/录取人数、录取最低分）。任何涉及分数与名额的回答都必须先调这个。",
      parameters: {
        type: "object",
        properties: {
          family: { type: "string", enum: ["0812", "0854", "0802"], description: "方向大类：0812 计算机学硕方向 / 0854 电子信息与计算机专硕 / 0802 机械" },
          region: { type: "string", description: "城市，如 南京、上海；不填表示全国" },
          school: { type: "string", description: "学校名或简称，如 南邮" },
          minLine: { type: "number", description: "只要复试线不低于这个值的学校" },
          maxLine: { type: "number", description: "只要复试线不高于这个值的学校" },
          limit: { type: "number", description: "返回条数，默认 8，最多 20" },
        },
        required: [],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "compare_schools",
      description:
        "把两所及以上的学校放在一起比：复试线差多少、名额差多少、推免占比、复试差额。学生问「哪个好考 / 哪个稳 / 选哪所」时用这个，不要凭印象答。",
      parameters: {
        type: "object",
        properties: {
          schools: { type: "array", items: { type: "string" }, description: "学校名，2–4 所" },
          family: { type: "string", enum: ["0812", "0854", "0802"] },
        },
        required: ["schools"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "explain_requirements",
      description:
        "算一所学校「考上的要求」：建议按多少分准备、单科不能低于多少、统考名额、复试差额风险。学生问「XX 大学要考多少分」时用这个。",
      parameters: {
        type: "object",
        properties: {
          school: { type: "string", description: "学校名或简称" },
          family: { type: "string", enum: ["0812", "0854", "0802"] },
        },
        required: ["school"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "build_plan",
      description:
        "按学生的估分算出冲 / 稳 / 保三档梯度表并保存到他的计划里。信息齐了（年级、专业、地区、分数或绩点）或学生说「帮我排/定方向/看能上哪」时调用。",
      parameters: {
        type: "object",
        properties: {
          family: { type: "string", enum: ["0812", "0854", "0802"] },
          regions: { type: "array", items: { type: "string" }, description: "城市列表；不填按全国" },
          estScore: { type: "number", description: "初试估分；不填则按绩点或档案推算并标注「估」" },
          degreePref: { type: "string", enum: ["ACADEMIC", "PROFESSIONAL"], description: "学硕 / 专硕偏好" },
        },
        required: [],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "search_resources",
      description: "在资料库（公共课笔记、真题、方法）里检索，返回匹配的文档标题与片段。回答复习方法类问题时用。",
      parameters: {
        type: "object",
        properties: {
          query: { type: "string", description: "要查的内容，如「数学二 复习顺序」" },
          subject: { type: "string", enum: ["数学", "英语", "政治", "专业课"] },
        },
        required: ["query"],
      },
    },
  },
];

// ---------------------------------------------------------------------------
// 参数解析：模型给的参数不可全信，一律按白名单收窄
// ---------------------------------------------------------------------------

function argObject(raw: string): Record<string, unknown> {
  try {
    const v = JSON.parse(raw || "{}");
    return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

function asFamily(v: unknown): Family | undefined {
  return typeof v === "string" && (FAMILIES as readonly string[]).includes(v) ? (v as Family) : undefined;
}

function asText(v: unknown, max = 40): string | undefined {
  if (typeof v !== "string") return undefined;
  const t = v.trim();
  return t ? t.slice(0, max) : undefined;
}

function asNumber(v: unknown, min: number, max: number): number | undefined {
  const n = typeof v === "number" ? v : typeof v === "string" ? Number(v) : NaN;
  if (!Number.isFinite(n)) return undefined;
  const r = Math.round(n);
  return r >= min && r <= max ? r : undefined;
}

function asTextList(v: unknown, max = 4): string[] | undefined {
  if (!Array.isArray(v)) return undefined;
  const list = v
    .map((x) => (typeof x === "string" ? x.trim() : ""))
    .filter(Boolean)
    .slice(0, max);
  return list.length ? list : undefined;
}

// ---------------------------------------------------------------------------
// 数据整形
// ---------------------------------------------------------------------------

type Row = Awaited<ReturnType<typeof prisma.benchmark.findMany>>[number];

function toBenchmarkRow(r: Row): BenchmarkRow {
  return {
    schoolCode: r.schoolCode,
    schoolName: r.schoolName,
    family: r.family,
    majorCode: r.majorCode,
    majorName: r.majorName,
    degreeType: r.degreeType,
    year: r.year,
    region: r.region,
    retestLine: r.retestLine,
    singleLine100: r.singleLine100,
    singleLine150: r.singleLine150,
    enrollPlan: r.enrollPlan,
    recommendExempt: r.recommendExempt,
    reexamCount: r.reexamCount,
    admitCount: r.admitCount,
    admitMin: r.admitMin,
    admitMax: r.admitMax,
    applicants: r.applicants,
    admits: r.admits,
    note: r.note,
    sourceUrl: r.sourceUrl,
    sourceName: r.sourceName,
    verifiedAt: r.verifiedAt,
  };
}

/** 记录 → 可引用的事实（数字全部来自记录本身） */
function factOf(r: Row, estScore = 0): Fact {
  const req = requirementForRow(toBenchmarkRow(r), estScore);
  const enroll = r.enrollPlan ?? null;
  const admitCount = r.admitCount ?? r.admits ?? null;
  const admitRatio =
    r.applicants != null && enroll != null && enroll > 0
      ? Math.round((r.applicants / enroll) * 10) / 10
      : r.applicants != null && admitCount != null && admitCount > 0
        ? Math.round((r.applicants / admitCount) * 10) / 10
        : null;
  return {
    schoolName: r.schoolName,
    majorName: r.majorName,
    year: r.year,
    retestLine: req?.requirements.retestLine ?? r.retestLine,
    targetScore: req?.requirements.targetScore ?? null,
    singleLine100: req?.requirements.singleLine100 ?? null,
    singleLine150: req?.requirements.singleLine150 ?? null,
    enrollPlan: req?.requirements.enrollPlan ?? null,
    recommendExempt: req?.requirements.recommendExempt ?? null,
    admitCount: req?.requirements.admitCount ?? null,
    reexamCount: req?.requirements.reexamCount ?? null,
    reexamRatio: req?.requirements.reexamRatio ?? null,
    exemptShare: req?.requirements.exemptShare ?? null,
    admitRatio,
    verified: Boolean(r.verifiedAt),
    sourceName: r.sourceName,
    sourceUrl: r.sourceUrl,
  };
}

function compactFact(f: Fact) {
  return {
    学校: f.schoolName,
    方向: f.majorName,
    年份: f.year,
    复试线: f.retestLine,
    建议目标分: f.targetScore,
    单科线_100: f.singleLine100,
    单科线_150: f.singleLine150,
    统考名额: f.enrollPlan,
    推免: f.recommendExempt,
    进复试: f.reexamCount,
    录取: f.admitCount,
    复试差额: f.reexamRatio,
    推免占计划: f.exemptShare,
    报录比: f.admitRatio,
    已核对: f.verified,
    来源: f.sourceName,
    来源地址: f.sourceUrl,
  };
}

async function schoolNames(): Promise<string[]> {
  const rows = await prisma.benchmark.findMany({ distinct: ["schoolName"], select: { schoolName: true } });
  return rows.map((r) => r.schoolName);
}

async function rowsOfSchool(school: string, family?: Family): Promise<Row[]> {
  // 简称先换成全名：库里是「南京邮电大学」，学生说「南邮」
  const all = await schoolNames();
  const full =
    all.find((n) => n === school) ??
    all.find((n) => n.includes(school) || school.includes(n)) ??
    all.find((n) => n.startsWith(school.slice(0, 2))) ??
    school;
  return prisma.benchmark.findMany({
    where: { schoolName: { contains: full }, ...(family ? { family } : {}) },
    orderBy: { year: "desc" },
  });
}

// ---------------------------------------------------------------------------
// 梯度表：工具层单独实现，避免和路由各写一份
// ---------------------------------------------------------------------------

export type PlanBuilt = {
  goalId: string;
  plan: PlanResult;
  count: number;
  estScore: number;
  estScoreEstimated: boolean;
};

/** 旧的 /api/agent 路由与新的助手循环共用这一份「建目标 + 算梯度」逻辑 */
export async function buildGoalAndPlan(
  studentId: string,
  input: {
    family: string;
    majorName: string;
    regions: string[];
    estScore: number;
    estScoreEstimated?: boolean;
    degreePref?: "ACADEMIC" | "PROFESSIONAL" | null;
    examYear?: number;
  },
): Promise<{ ok: true; built: PlanBuilt } | { ok: false; covered: string[] }> {
  const existing = await prisma.goal.findFirst({
    where: { studentId, status: { in: ["DRAFT", "CONFIRMED"] } },
    orderBy: { createdAt: "desc" },
  });

  const goalData = {
    majorCode: input.family,
    majorName: input.majorName,
    degreeType:
      input.degreePref === "PROFESSIONAL" ? ("PROFESSIONAL" as const) : ("ACADEMIC" as const),
    examYear: input.examYear ?? new Date().getFullYear() + 2,
    regions: input.regions.length ? input.regions : ["全国"],
    estScore: input.estScore,
    status: "CONFIRMED" as const,
  };

  const goal = existing
    ? await prisma.goal.update({ where: { id: existing.id }, data: goalData })
    : await prisma.goal.create({ data: { studentId, ...goalData } });

  const computed = await computeAndSavePlan({
    goalId: goal.id,
    majorCode: goal.majorCode,
    regions: goal.regions,
    estScore: input.estScore,
    estScoreEstimated: input.estScoreEstimated,
    degreePref: input.degreePref ?? null,
  });

  if (!computed.ok) return { ok: false, covered: computed.covered };

  return {
    ok: true,
    built: {
      goalId: goal.id,
      plan: computed.plan,
      count: computed.count,
      estScore: input.estScore,
      estScoreEstimated: Boolean(input.estScoreEstimated),
    },
  };
}

function planPayload(built: PlanBuilt) {
  const tiers: Record<string, unknown> = {};
  (["REACH", "MATCH", "SAFE"] as Tier[]).forEach((t) => {
    tiers[t] = built.plan.tiers[t].map((p) => ({
      学校: p.schoolName,
      方向: p.majorName,
      复试线: p.retestLine,
      建议目标分: p.requirements.targetScore,
      还差多少分: p.targetGap,
      统考名额: p.requirements.enrollPlan,
      推免: p.requirements.recommendExempt,
      复试差额: p.requirements.reexamRatio,
      单科线: `${p.requirements.singleLine100 ?? "—"} / ${p.requirements.singleLine150 ?? "—"}`,
      风险: p.riskNotes,
      来源: p.requirements.sourceName,
    }));
  });
  return {
    估分: built.estScore,
    估分是推算的: built.estScoreEstimated,
    库里候选: built.plan.coverage.found,
    已核对条数: built.plan.coverage.verifiedCount,
    缺数据的地区: built.plan.coverage.missingRegions,
    三档: tiers,
  };
}

// ---------------------------------------------------------------------------
// 执行
// ---------------------------------------------------------------------------

export async function runTool(name: string, rawArgs: string, ctx: ToolCtx): Promise<ToolRun> {
  const args = argObject(rawArgs);

  try {
    if (name === "read_profile") {
      const s = await prisma.student.findUnique({ where: { id: ctx.studentId } });
      const goal = await prisma.goal.findFirst({
        where: { studentId: ctx.studentId, status: { in: ["DRAFT", "CONFIRMED"] } },
        orderBy: { createdAt: "desc" },
      });
      const items = goal
        ? await prisma.planItem.findMany({ where: { goalId: goal.id }, select: { tier: true, schoolName: true } })
        : [];
      return {
        name,
        label: "读了你的档案",
        ok: true,
        data: {
          年级: s?.gradeLabel ?? (s?.grade ? `${s.grade} 级` : null),
          专业: s?.majorName ?? null,
          地区: s?.region ?? null,
          已存估分: goal?.estScore ?? null,
          上次方向: goal ? { 方向: goal.majorName, 地区: goal.regions, 学位: goal.degreeType } : null,
          梯度表条数: items.length,
          梯度表: items.slice(0, 9).map((i) => `${i.tier}:${i.schoolName}`),
        },
      };
    }

    if (name === "query_benchmarks") {
      const family = asFamily(args.family);
      const region = asText(args.region, 12);
      const school = asText(args.school, 20);
      const limit = asNumber(args.limit, 1, 20) ?? 8;
      const minLine = asNumber(args.minLine, 100, 500);
      const maxLine = asNumber(args.maxLine, 100, 500);

      const rows = await prisma.benchmark.findMany({
        where: {
          ...(family ? { family } : {}),
          ...(region && region !== "全国" ? { region: { contains: region } } : {}),
          ...(school ? { schoolName: { contains: school } } : {}),
          ...(minLine != null || maxLine != null
            ? {
                retestLine: {
                  ...(minLine != null ? { gte: minLine } : {}),
                  ...(maxLine != null ? { lte: maxLine } : {}),
                },
              }
            : {}),
        },
        orderBy: [{ schoolName: "asc" }, { year: "desc" }],
        take: limit,
      });

      const facts = rows.map((r) => factOf(r));
      return {
        name,
        label: `查院校库（${rows.length} 条）`,
        ok: true,
        data: {
          条数: rows.length,
          方向: family ? FAMILY_NAME[family] : "全部",
          数据: facts.map(compactFact),
          提示: rows.length === 0 ? "库里没有匹配记录，别编数据，直接告诉学生没查到并给替代方向" : undefined,
        },
      };
    }

    if (name === "compare_schools") {
      const schools = asTextList(args.schools, 4) ?? [];
      const family = asFamily(args.family);
      if (schools.length < 2) {
        return { name, label: "比对失败", ok: false, data: { 错误: "至少给两所学校" } };
      }
      const found: Fact[] = [];
      const missing: string[] = [];
      for (const s of schools) {
        const rows = await rowsOfSchool(s, family);
        if (rows.length === 0) {
          missing.push(s);
          continue;
        }
        // 同校多年份只取最新一条，避免同一所学校重复出现
        found.push(factOf(rows[0]));
      }
      const cmp = compareFacts(found);
      return {
        name,
        label: `比了 ${found.length} 所学校`,
        ok: found.length >= 2,
        data: {
          查到: found.map(compactFact),
          库里没有: missing.length ? missing : undefined,
          对照: cmp ? { 差值: cmp.deltas, 判断依据: cmp.judgement, 逐校: cmp.text } : null,
          提示: found.length < 2 ? "能对上的学校不足两所，只能就查到的讲，缺的要说明" : undefined,
        },
      };
    }

    if (name === "explain_requirements") {
      const school = asText(args.school, 20);
      const family = asFamily(args.family);
      if (!school) return { name, label: "查要求失败", ok: false, data: { 错误: "缺学校名" } };
      const rows = await rowsOfSchool(school, family);
      if (rows.length === 0) {
        return {
          name,
          label: "查要求（0 条）",
          ok: false,
          data: { 错误: `库里没有「${school}」的公示数据`, 覆盖方向: Object.entries(FAMILY_NAME) },
        };
      }
      const picked = rows.slice(0, 2).map((r) => {
        const req = requirementForRow(toBenchmarkRow(r), 0);
        return {
          学校: r.schoolName,
          方向: r.majorName,
          年份: r.year,
          要求: req?.requirements ?? null,
          要求逐条: req?.requirementLines ?? [],
          风险: req?.riskNotes ?? [],
          来源: r.sourceName,
          来源地址: r.sourceUrl,
          已核对: Boolean(r.verifiedAt),
        };
      });
      return { name, label: `算了 ${picked.length} 条要求`, ok: true, data: { 结果: picked } };
    }

    if (name === "build_plan") {
      const s = await prisma.student.findUnique({ where: { id: ctx.studentId } });
      const family = asFamily(args.family) ?? (s?.majorCode as Family | undefined) ?? "0812";
      const regions = asTextList(args.regions, 4) ?? (s?.region ? [s.region] : ["全国"]);
      const rawScore = asNumber(args.estScore, 180, 500);
      const gpa = s?.gpa ?? null;
      const estScore = rawScore ?? (gpa ? Math.round(Math.max(250, Math.min(400, 285 + (gpa - 3.2) * 55))) : 320);
      const estimated = rawScore == null;
      const degreePref =
        (args.degreePref === "PROFESSIONAL" || args.degreePref === "ACADEMIC" ? args.degreePref : null) ??
        null;

      const built = await buildGoalAndPlan(ctx.studentId, {
        family,
        majorName: FAMILY_NAME[family],
        regions,
        estScore,
        estScoreEstimated: estimated,
        degreePref,
      });

      if (!built.ok) {
        return {
          name,
          label: "算梯度表（无数据）",
          ok: false,
          data: { 错误: `库里没有这个方向的院校数据`, 已覆盖: built.covered },
        };
      }
      return {
        name,
        label: `规则层重算梯度表（${built.built.count} 条）`,
        ok: true,
        data: { goalId: built.built.goalId, ...planPayload(built.built) },
      };
    }

    if (name === "search_resources") {
      const query = asText(args.query, 60);
      const subject = asText(args.subject, 6);
      if (!query) return { name, label: "查资料失败", ok: false, data: { 错误: "缺查询词" } };
      const res = await retrieve(query, { subject, topK: 4 });
      return {
        name,
        label: `查资料库（${res.hits.length} 条）`,
        ok: res.hits.length > 0,
        data: {
          命中: res.hits.map((h) => ({
            标题: h.title,
            科目: h.subject,
            片段: h.content.slice(0, 160),
            文档ID: h.docId,
          })),
          方式: res.mode,
          提示: res.hits.length === 0 ? "资料库里没有这块内容，直说没有，别编书名" : undefined,
        },
      };
    }

    return { name, label: "未知工具", ok: false, data: { 错误: `没有名为 ${name} 的工具` } };
  } catch (e) {
    return {
      name,
      label: "工具出错",
      ok: false,
      data: { 错误: e instanceof Error ? e.message : String(e) },
    };
  }
}

export { schoolNames, requirementText as requirementTextOf, FAMILY_NAME };
