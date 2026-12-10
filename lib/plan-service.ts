import { prisma } from "./db";
import { buildPlan } from "./rules/plan";
import type { PlanResult } from "./rules/types";

/**
 * 梯度表的唯一计算入口。
 * Agent 对话、/api/goals/:id/plan、页面首屏都走这里，避免三处算法漂移。
 *
 * 取数口径：按「报考方向大类」（0812 / 0854 / 0802）+ 地区过滤，
 * 不再按某个六位专业代码过滤 —— 学生说「计算机」，学硕 081200、
 * 专硕 085404、软件工程 083500 都该进候选池。
 */

export type ComputeInput = {
  goalId: string;
  /** 报考方向大类：0812 / 0854 / 0802 */
  majorCode: string;
  regions: string[];
  estScore: number;
  estScoreEstimated?: boolean;
  degreePref?: "ACADEMIC" | "PROFESSIONAL" | null;
};

export async function coveredMajors() {
  const rows = await prisma.benchmark.findMany({
    distinct: ["family"],
    select: { family: true },
  });
  return rows.map((r) => r.family).filter(Boolean);
}

export async function computeAndSavePlan(
  input: ComputeInput,
): Promise<{ ok: true; plan: PlanResult; count: number } | { ok: false; covered: string[] }> {
  const regions = input.regions?.length ? input.regions : ["全国"];
  const nationwide = regions.includes("全国");

  const rows = await prisma.benchmark.findMany({
    where: {
      family: input.majorCode,
      ...(nationwide ? {} : { region: { in: regions } }),
    },
  });

  if (rows.length === 0) {
    return { ok: false, covered: await coveredMajors() };
  }

  const plan = buildPlan(
    input.estScore,
    rows.map((r) => ({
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
    })),
    { estScoreEstimated: input.estScoreEstimated, degreePref: input.degreePref ?? null },
  );

  const missingRegions = Array.from(
    new Set(
      regions
        .filter((r) => r !== "全国")
        .filter((r) => !rows.some((row) => row.region === r)),
    ),
  );
  plan.coverage.missingRegions = missingRegions;

  // 落库时用「它被放在哪一档」（slot），原档位放进 basis.filledFrom，
  // 这样页面三列每列都能凑满 3 条，用户又能看见哪条是从邻档补来的。
  const entries = (["REACH", "MATCH", "SAFE"] as const).flatMap((slot) =>
    plan.tiers[slot].map((e) => ({ slot, entry: e })),
  );

  await prisma.$transaction([
    prisma.planItem.deleteMany({ where: { goalId: input.goalId } }),
    prisma.planItem.createMany({
      data: entries.map(({ slot, entry: e }) => ({
        goalId: input.goalId,
        schoolCode: e.schoolCode,
        schoolName: e.schoolName,
        majorName: e.majorName,
        tier: slot,
        retestLine: e.retestLine,
        admitRatio: e.admitRatio,
        gapScore: e.gapScore,
        gapReason: e.gapReason,
        basis: {
          estScore: input.estScore,
          estScoreEstimated: Boolean(input.estScoreEstimated),
          year: e.latestYear,
          majorCode: e.majorCode,
          degreeType: e.degreeType,
          targetGap: e.targetGap,
          requirementLines: e.requirementLines,
          riskNotes: e.riskNotes,
          requirements: e.requirements,
          filledFrom: e.filledFrom ?? null,
        },
        sourceRefs: e.sourceRefs,
        isRuleOnly: true,
      })),
    }),
  ]);

  return { ok: true, plan, count: entries.length };
}
