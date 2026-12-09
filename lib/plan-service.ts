import { prisma } from "./db";
import { buildPlan } from "./rules/plan";
import type { PlanResult } from "./rules/types";

/**
 * 梯度表的唯一计算入口。
 * Agent 对话、/api/goals/:id/plan、页面首屏都走这里，避免三处算法漂移。
 */

export type ComputeInput = {
  goalId: string;
  majorCode: string;
  regions: string[];
  estScore: number;
  estScoreEstimated?: boolean;
};

export async function coveredMajors() {
  const rows = await prisma.benchmark.findMany({
    distinct: ["majorCode"],
    select: { majorCode: true },
  });
  return rows.map((r) => r.majorCode);
}

export async function computeAndSavePlan(
  input: ComputeInput,
): Promise<{ ok: true; plan: PlanResult; count: number } | { ok: false; covered: string[] }> {
  const regions = input.regions?.length ? input.regions : ["全国"];
  const nationwide = regions.includes("全国");

  const rows = await prisma.benchmark.findMany({
    where: {
      majorCode: input.majorCode,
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
      majorCode: r.majorCode,
      majorName: r.majorName,
      year: r.year,
      retestLine: r.retestLine,
      admitMin: r.admitMin,
      admitMax: r.admitMax,
      applicants: r.applicants,
      admits: r.admits,
      sourceUrl: r.sourceUrl,
    })),
    { estScoreEstimated: input.estScoreEstimated },
  );

  const missingRegions = Array.from(
    new Set(
      regions
        .filter((r) => r !== "全国")
        .filter((r) => !rows.some((row) => row.region === r)),
    ),
  );
  plan.coverage.missingRegions = missingRegions;

  const entries = [...plan.tiers.REACH, ...plan.tiers.MATCH, ...plan.tiers.SAFE];

  await prisma.$transaction([
    prisma.planItem.deleteMany({ where: { goalId: input.goalId } }),
    prisma.planItem.createMany({
      data: entries.map((e) => ({
        goalId: input.goalId,
        schoolCode: e.schoolCode,
        schoolName: e.schoolName,
        majorName: e.majorName,
        tier: e.tier,
        retestLine: e.retestLine,
        admitRatio: e.admitRatio,
        gapScore: e.gapScore,
        gapReason: e.gapReason,
        basis: {
          estScore: input.estScore,
          estScoreEstimated: Boolean(input.estScoreEstimated),
          year: e.latestYear,
        },
        sourceRefs: e.sourceRefs,
        isRuleOnly: true,
      })),
    }),
  ]);

  return { ok: true, plan, count: entries.length };
}
