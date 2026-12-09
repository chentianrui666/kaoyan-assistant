import { z } from "zod";
import { prisma } from "@/lib/db";
import { requireStudent } from "@/lib/auth";
import { fail, ok } from "@/lib/api";

export const dynamic = "force-dynamic";

/** 任务抽屉里要显示这条任务记过什么，所以这里必须给一个 GET，只给 POST 页面会 405 */
export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const auth = await requireStudent(req);
  if (!auth.ok) return auth.response;
  const { id } = await ctx.params;

  const task = await prisma.task.findFirst({ where: { id, studentId: auth.student.id } });
  if (!task) return fail("NOT_FOUND", "任务不存在");

  const items = await prisma.taskLog.findMany({
    where: { taskId: id },
    orderBy: { loggedAt: "desc" },
    select: { id: true, note: true, minutes: true, loggedAt: true },
  });

  const totalMinutes = items.reduce((sum, l) => sum + (l.minutes ?? 0), 0);
  return ok({ items, totalMinutes });
}

const schema = z.object({
  note: z.string().trim().min(1, "写一句话再提交").max(500),
  minutes: z.number().int().min(1).max(1440).nullable().optional(),
});

export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const auth = await requireStudent(req);
  if (!auth.ok) return auth.response;
  const { id } = await ctx.params;

  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return fail("INVALID_ARGUMENT", parsed.error.issues[0]?.message ?? "参数不合法", {
      field: parsed.error.issues[0]?.path?.join("."),
    });
  }

  const task = await prisma.task.findFirst({
    where: { id, studentId: auth.student.id },
  });
  if (!task) return fail("NOT_FOUND", "任务不存在");

  const log = await prisma.taskLog.create({
    data: {
      taskId: id,
      note: parsed.data.note,
      minutes: parsed.data.minutes ?? null,
    },
  });

  // 记了进度就说明真的在推进，顺手把待办挪到进行中
  if (task.status === "TODO") {
    await prisma.task.update({ where: { id }, data: { status: "DOING" } });
  }

  return ok(log, { status: 201 });
}
