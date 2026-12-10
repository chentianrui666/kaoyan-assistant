import { prisma } from "@/lib/db";
import { requireStudent } from "@/lib/auth";
import { fail, ok } from "@/lib/api";
import { computeAndSavePlan } from "@/lib/plan-service";

export const dynamic = "force-dynamic";

/** 纯规则端点：断网也能出表，结果与有模型时完全一致 */
export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const auth = await requireStudent(req);
  if (!auth.ok) return auth.response;
  const { id } = await ctx.params;

  const goal = await prisma.goal.findFirst({
    where: { id, studentId: auth.student.id },
  });
  if (!goal) return fail("NOT_FOUND", "目标不存在");

  const result = await computeAndSavePlan({
    goalId: goal.id,
    majorCode: goal.majorCode,
    regions: goal.regions,
    estScore: goal.estScore ?? 300,
    degreePref: goal.degreeType === "PROFESSIONAL" ? "PROFESSIONAL" : "ACADEMIC",
  });

  if (!result.ok) {
    return fail("DATA_NOT_COVERED", "该专业还没有院校数据，无法出梯度表", {
      coveredMajors: result.covered,
      majorName: goal.majorName,
    });
  }

  return ok({
    goalId: goal.id,
    generatedAt: new Date().toISOString(),
    estScore: result.plan.estScore,
    estScoreEstimated: result.plan.estScoreEstimated,
    tiers: result.plan.tiers,
    coverage: result.plan.coverage,
  });
}
