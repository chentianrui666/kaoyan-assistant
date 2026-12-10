import { prisma } from "@/lib/db";
import { requireStudent } from "@/lib/auth";
import { fail, sseResponse } from "@/lib/api";
import { extractSlots, type Slots } from "@/lib/rules/slots";
import { runTurn } from "@/lib/agent/loop";

export const dynamic = "force-dynamic";

/** 问到第 6 轮还没齐，就不再追问，用缺省值排一版 */
const MAX_ROUNDS = 6;

/**
 * 一句话进来：抽槽位（规则层保留，用于「已经知道什么」和快捷按钮）→ 交给助手循环。
 *
 * 助手循环自己决定查什么：可以查院校库、比学校、算要求、算梯度表、查资料库，
 * 查几次由它判断；没配模型时同一个循环换成规则引擎，接口行为不变。
 */
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const auth = await requireStudent(req);
  if (!auth.ok) return auth.response;
  const { id } = await ctx.params;

  const body = (await req.json().catch(() => null)) as { content?: string } | null;
  const content = body?.content?.trim();
  if (!content) return fail("INVALID_ARGUMENT", "写一句话再发");

  const session = await prisma.agentSession.findFirst({
    where: { id, studentId: auth.student.id },
    include: { messages: { orderBy: { createdAt: "asc" } } },
  });
  if (!session) return fail("NOT_FOUND", "会话不存在，刷新页面重开一个");

  const prev = (session.slots ?? {}) as Slots;
  const slots = extractSlots(content, prev);

  const history = session.messages.map((m) => ({ role: m.role, content: m.content }));
  const rounds = session.messages.filter((m) => m.role === "user").length + 1;

  await prisma.agentMessage.create({
    data: { sessionId: session.id, role: "user", content },
  });

  const result = await runTurn({
    studentId: auth.student.id,
    slots,
    text: content,
    history,
    forcePlan: rounds >= MAX_ROUNDS,
  });

  const saved = await prisma.agentMessage.create({
    data: {
      sessionId: session.id,
      role: "assistant",
      content: result.text,
      degraded: result.modelUsed === null,
      modelUsed: result.modelUsed,
      // 这一轮它做了什么，留痕：谁都能查这条回答背后调过哪些工具
      toolCalls: { trace: result.trace, unverified: result.unverified },
    },
  });

  await prisma.agentSession.update({
    where: { id: session.id },
    data: {
      slots: slots as object,
      ...(result.goalId ? { goalId: result.goalId } : {}),
      ...(result.planReady ? { stage: "PLANNING" as const } : {}),
    },
  });

  return sseResponse(result.text, {
    degraded: result.modelUsed === null,
    source: result.modelUsed ? "mixed" : "rule",
    messageId: saved.id,
    modelUsed: result.modelUsed,
    extra: {
      trace: result.trace,
      planReady: result.planReady,
      goalId: result.goalId,
      quickReplies: result.quickReplies,
      unverified: result.unverified,
    },
  });
}
