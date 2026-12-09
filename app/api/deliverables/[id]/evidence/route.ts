import { z } from "zod";
import { prisma } from "@/lib/db";
import { requireStudent } from "@/lib/auth";
import { fail, ok } from "@/lib/api";

export const dynamic = "force-dynamic";

const schema = z.object({
  confirmerName: z.string().trim().min(2, "填确认人姓名").max(20),
  confirmerRole: z.enum(["MENTOR", "TEACHER", "ENTERPRISE", "ORGANIZER"]),
  confirmerContact: z.string().trim().max(60).optional(),
  remark: z.string().trim().max(200).optional(),
});

export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const auth = await requireStudent(req);
  if (!auth.ok) return auth.response;
  const { id } = await ctx.params;

  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return fail("INVALID_ARGUMENT", parsed.error.issues[0]?.message ?? "参数不合法");
  }

  const deliverable = await prisma.deliverable.findFirst({
    where: { id, task: { studentId: auth.student.id } },
    include: { task: true },
  });
  if (!deliverable) return fail("NOT_FOUND", "成果不存在");

  // 红线一：自己不能给自己确认
  if (parsed.data.confirmerName === auth.student.nickname) {
    return fail("CONFLICT", "确认人不能是本人——这条记录要么有别人签字，要么不算数");
  }

  // 红线二：同一份成果同一个人只确认一次（唯一索引兜底，这里先给中文提示）
  const dup = await prisma.evidence.findFirst({
    where: { deliverableId: id, confirmerName: parsed.data.confirmerName },
  });
  if (dup) return fail("CONFLICT", "这位老师已经确认过了，换一位或者不用重复提交");

  const evidence = await prisma.evidence.create({
    data: {
      deliverableId: id,
      confirmerName: parsed.data.confirmerName,
      confirmerRole: parsed.data.confirmerRole,
      confirmerContact: parsed.data.confirmerContact ?? null,
      remark: parsed.data.remark ?? null,
      // 时间由服务端写，不接受客户端传
      confirmedAt: new Date(),
    },
  });

  return ok({ ...evidence, pendingVerify: true }, { status: 201 });
}
