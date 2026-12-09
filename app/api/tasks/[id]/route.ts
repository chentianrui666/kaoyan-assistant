import { z } from "zod";
import { prisma } from "@/lib/db";
import { requireStudent } from "@/lib/auth";
import { fail, ok } from "@/lib/api";

export const dynamic = "force-dynamic";

const schema = z.object({
  status: z.enum(["TODO", "DOING", "DONE", "SKIPPED"]).optional(),
  title: z.string().trim().min(1).max(80).optional(),
  priority: z.number().int().min(1).max(3).optional(),
  dueDate: z.string().datetime({ offset: true }).nullable().optional(),
});

export async function PATCH(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const auth = await requireStudent(req);
  if (!auth.ok) return auth.response;
  const { id } = await ctx.params;

  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return fail("INVALID_ARGUMENT", parsed.error.issues[0]?.message ?? "参数不合法");
  }
  if (Object.keys(parsed.data).length === 0) {
    return fail("INVALID_ARGUMENT", "没有要改的字段");
  }

  // 先按 studentId 查，越权一律 404，不泄露「这条任务存在」
  const existing = await prisma.task.findFirst({
    where: { id, studentId: auth.student.id },
  });
  if (!existing) return fail("NOT_FOUND", "任务不存在");

  const nextStatus = parsed.data.status;
  const task = await prisma.task.update({
    where: { id },
    data: {
      ...parsed.data,
      dueDate:
        parsed.data.dueDate === undefined
          ? undefined
          : parsed.data.dueDate === null
            ? null
            : new Date(parsed.data.dueDate),
      ...(nextStatus === "DONE" && existing.status !== "DONE"
        ? { completedAt: new Date() }
        : {}),
      ...(nextStatus && nextStatus !== "DONE" ? { completedAt: null } : {}),
    },
  });

  // 只勾完成不写日志，记录链会断，所以由服务端补一条
  if (nextStatus === "DONE" && existing.status !== "DONE") {
    await prisma.taskLog.create({
      data: { taskId: id, note: "标记完成", minutes: null },
    });
  }

  return ok(task);
}
