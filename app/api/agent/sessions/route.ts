import { prisma } from "@/lib/db";
import { requireStudent } from "@/lib/auth";
import { ok } from "@/lib/api";
import {
  describeSlots,
  nextQuestion,
  openingLine,
  type Slots,
} from "@/lib/rules/slots";

export const dynamic = "force-dynamic";

/** 新建对话：开场白必须是问题，不是功能介绍 */
export async function POST(req: Request) {
  const auth = await requireStudent(req);
  if (!auth.ok) return auth.response;

  const body = await req.json().catch(() => ({}));
  const stage = body?.stage === "QA" ? "QA" : "ORIENTATION";

  // 档案里已有的信息不重复问
  const prefill: Slots = {};
  const s = auth.student;
  if (s.grade) {
    prefill.grade = s.grade;
    prefill.gradeLevel = Math.min(5, Math.max(1, new Date().getFullYear() - s.grade + 1));
  }
  if (s.majorCode && s.majorName) {
    prefill.majorCode = s.majorCode;
    prefill.majorName = s.majorName;
  }
  if (s.gpa) prefill.gpa = s.gpa;
  if (s.region) prefill.regions = [s.region];

  const q = nextQuestion(prefill);
  const hasProfile = Boolean(prefill.grade && prefill.majorCode && prefill.regions?.length && (prefill.gpa || prefill.estScore));
  const text = q
    ? q.text
    : hasProfile
      ? `我这边记着你是${describeSlots(prefill)}。还按这个方向排吗？回「是」我直接出冲稳保；想改哪一项，直接说新的就行。`
      : openingLine();
  const quickReplies = q
    ? q.quickReplies
    : hasProfile
      ? ["是，按这个排", "改地区", "改估分"]
      : [];

  const session = await prisma.agentSession.create({
    data: {
      studentId: s.id,
      stage,
      slots: prefill as object,
      messages: {
        create: {
          role: "assistant",
          content: text,
          degraded: true,
          modelUsed: null,
        },
      },
    },
    include: { messages: true },
  });

  return ok(
    {
      id: session.id,
      stage: session.stage,
      slots: prefill,
      quickReplies,
      openingMessage: session.messages[0],
    },
    { degraded: true, source: "rule", status: 201 },
  );
}
