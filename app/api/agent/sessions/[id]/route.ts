import { prisma } from "@/lib/db";
import { requireStudent } from "@/lib/auth";
import { fail, ok } from "@/lib/api";

export const dynamic = "force-dynamic";

export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const auth = await requireStudent(req);
  if (!auth.ok) return auth.response;
  const { id } = await ctx.params;

  const session = await prisma.agentSession.findFirst({
    where: { id, studentId: auth.student.id },
    include: { messages: { orderBy: { createdAt: "asc" } } },
  });
  if (!session) return fail("NOT_FOUND", "会话不存在");

  return ok({
    id: session.id,
    stage: session.stage,
    slots: session.slots,
    goalId: session.goalId,
    messages: session.messages,
  });
}
