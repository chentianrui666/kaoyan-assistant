import { prisma } from "@/lib/db";
import { requireStudent } from "@/lib/auth";
import { fail, ok } from "@/lib/api";

export const dynamic = "force-dynamic";

/** 删掉一条奖惩：材料随记录级联删除（record_files 的 ON DELETE CASCADE） */
export async function DELETE(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const auth = await requireStudent(req);
  if (!auth.ok) return auth.response;
  const { id } = await ctx.params;

  const record = await prisma.studentRecord.findFirst({
    where: { id, studentId: auth.student.id },
    select: { id: true },
  });
  if (!record) return fail("NOT_FOUND", "这条记录不属于你，或者已经被删掉了");

  await prisma.studentRecord.delete({ where: { id } });
  return ok({ id, deleted: true });
}
