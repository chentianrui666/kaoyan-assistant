import { prisma } from "@/lib/db";
import { requireStudent } from "@/lib/auth";
import { ok } from "@/lib/api";

export const dynamic = "force-dynamic";

function daysLeft(date: Date | null) {
  if (!date) return null;
  return Math.ceil((date.getTime() - Date.now()) / (1000 * 60 * 60 * 24));
}

/** /plan 页首屏用：一次把目标、梯度表、任务、交付物、卡片拿全，少三次往返 */
export async function GET(req: Request) {
  const auth = await requireStudent(req);
  if (!auth.ok) return auth.response;

  const goal = await prisma.goal.findFirst({
    where: { studentId: auth.student.id, status: { in: ["DRAFT", "CONFIRMED"] } },
    orderBy: { createdAt: "desc" },
    include: { planItems: { orderBy: { gapScore: "desc" } } },
  });

  const tasks = await prisma.task.findMany({
    where: { studentId: auth.student.id },
    orderBy: [{ status: "asc" }, { dueDate: "asc" }],
    include: {
      logs: { orderBy: { loggedAt: "desc" }, take: 5 },
      deliverables: { include: { evidences: true } },
    },
  });

  const card = await prisma.experienceCard.findFirst({
    where: { studentId: auth.student.id },
    orderBy: { createdAt: "desc" },
  });

  const stats = {
    todo: tasks.filter((t) => t.status === "TODO").length,
    doing: tasks.filter((t) => t.status === "DOING").length,
    done: tasks.filter((t) => t.status === "DONE").length,
    skipped: tasks.filter((t) => t.status === "SKIPPED").length,
    deliverables: tasks.reduce((n, t) => n + t.deliverables.length, 0),
    evidenced: tasks.reduce(
      (n, t) => n + t.deliverables.filter((d) => d.evidences.length > 0).length,
      0,
    ),
  };

  return ok({
    goal: goal
      ? {
          id: goal.id,
          majorName: goal.majorName,
          examYear: goal.examYear,
          regions: goal.regions,
          estScore: goal.estScore,
          status: goal.status,
        }
      : null,
    planItems: goal
      ? goal.planItems.map((p) => {
          const basis = (p.basis ?? {}) as {
            requirements?: Record<string, unknown>;
            requirementLines?: string[];
            riskNotes?: string[];
            targetGap?: number;
            majorCode?: string;
            degreeType?: string | null;
            filledFrom?: string | null;
          };
          return {
            id: p.id,
            schoolCode: p.schoolCode,
            schoolName: p.schoolName,
            majorName: p.majorName,
            tier: p.tier,
            retestLine: p.retestLine,
            admitRatio: p.admitRatio,
            gapScore: p.gapScore,
            gapReason: p.gapReason,
            sourceRefs: p.sourceRefs,
            requirements: basis.requirements ?? null,
            requirementLines: basis.requirementLines ?? [],
            riskNotes: basis.riskNotes ?? [],
            targetGap: basis.targetGap ?? null,
            degreeType: basis.degreeType ?? null,
            filledFrom: basis.filledFrom ?? null,
            hasTasks: tasks.some((t) => t.planItemId === p.id),
          };
        })
      : [],
    tasks: tasks.map((t) => ({
      id: t.id,
      title: t.title,
      detail: t.detail,
      kind: t.kind,
      priority: t.priority,
      status: t.status,
      dueDate: t.dueDate?.toISOString() ?? null,
      daysLeft: daysLeft(t.dueDate),
      planItemId: t.planItemId,
      logCount: t.logs.length,
      lastLog: t.logs[0]?.note ?? null,
      deliverables: t.deliverables.map((d) => ({
        id: d.id,
        title: d.title,
        kind: d.kind,
        fileUrl: d.fileUrl,
        evidences: d.evidences.map((e) => ({
          id: e.id,
          confirmerName: e.confirmerName,
          confirmerRole: e.confirmerRole,
          confirmedAt: e.confirmedAt.toISOString(),
        })),
      })),
    })),
    card: card
      ? { id: card.id, title: card.title, summary: card.summary, shareSlug: card.shareSlug }
      : null,
    stats,
  });
}
