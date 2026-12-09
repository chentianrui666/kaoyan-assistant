import { z } from "zod";
import { prisma } from "@/lib/db";
import { requireStudent } from "@/lib/auth";
import { fail, ok } from "@/lib/api";
import { tasksForPlan } from "@/lib/rules/tasks";
import type { Tier } from "@/lib/rules/types";

export const dynamic = "force-dynamic";

const schema = z.object({
  planItemIds: z.array(z.string().min(1)).min(1, "先选至少一所院校"),
  weeks: z.number().int().min(4).max(24).default(12),
});

export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const auth = await requireStudent(req);
  if (!auth.ok) return auth.response;
  const { id } = await ctx.params;

  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return fail("INVALID_ARGUMENT", parsed.error.issues[0]?.message ?? "参数不合法");
  }

  const goal = await prisma.goal.findFirst({
    where: { id, studentId: auth.student.id },
    include: { planItems: { where: { id: { in: parsed.data.planItemIds } } } },
  });
  if (!goal) return fail("NOT_FOUND", "目标不存在");
  if (goal.planItems.length === 0) return fail("INVALID_ARGUMENT", "选中的院校不属于这个目标");

  const existing = await prisma.task.findMany({
    where: { planItemId: { in: goal.planItems.map((p) => p.id) } },
    select: { planItemId: true },
  });
  const done = new Set(existing.map((t) => t.planItemId));
  const todo = goal.planItems.filter((p) => !done.has(p.id));

  if (todo.length === 0) {
    return ok({ created: 0, skipped: goal.planItems.length, message: "这些院校的任务已经生成过了" });
  }

  const planned = tasksForPlan(
    todo.map((p) => ({
      schoolName: p.schoolName,
      majorName: p.majorName,
      tier: p.tier as Tier,
      gapScore: p.gapScore ?? 0,
      retestLine: p.retestLine ?? 0,
    })),
    { weeks: parsed.data.weeks, gpa: auth.student.gpa ?? undefined },
  );

  const created = [];
  for (let i = 0; i < planned.length; i++) {
    const p = planned[i];
    const planItem = todo[Math.floor(i / 4)];
    created.push(
      await prisma.task.create({
        data: {
          studentId: auth.student.id,
          goalId: goal.id,
          planItemId: planItem.id,
          title: p.title,
          detail: p.detail,
          kind: p.kind,
          priority: p.priority,
          dueDate: p.dueDate,
          status: "TODO",
        },
      }),
    );
  }

  // 顺手把目标从草稿转正：能拆任务说明学生认了这个方向
  if (goal.status === "DRAFT") {
    await prisma.goal.update({ where: { id: goal.id }, data: { status: "CONFIRMED" } });
  }

  return ok(
    {
      created: created.length,
      skipped: goal.planItems.length - todo.length,
      tasks: created.map((t) => ({
        id: t.id,
        title: t.title,
        kind: t.kind,
        priority: t.priority,
        dueDate: t.dueDate?.toISOString() ?? null,
        status: t.status,
      })),
    },
    { status: 201, source: "rule", degraded: true },
  );
}
