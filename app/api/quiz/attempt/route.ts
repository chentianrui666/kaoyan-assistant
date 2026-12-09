import { z } from "zod";
import { prisma } from "@/lib/db";
import { requireStudent } from "@/lib/auth";
import { ok, fail } from "@/lib/api";

export const dynamic = "force-dynamic";

const schema = z.object({
  answers: z
    .array(z.object({ itemId: z.string().min(1), choice: z.string().min(1) }))
    .min(1, "至少答一题"),
});

export async function POST(req: Request) {
  const auth = await requireStudent(req);
  if (!auth.ok) return auth.response;

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return fail("INVALID_ARGUMENT", "请求体不是合法 JSON");
  }

  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    return fail("INVALID_ARGUMENT", parsed.error.issues[0]?.message ?? "参数不合法");
  }

  const items = await prisma.quizItem.findMany({
    where: { id: { in: parsed.data.answers.map((a) => a.itemId) } },
  });
  if (items.length === 0) return fail("NOT_FOUND", "题目不存在");

  const byId = new Map(items.map((i) => [i.id, i]));

  const results = parsed.data.answers.map((a) => {
    const item = byId.get(a.itemId);
    const correct = item?.answer === a.choice;
    return {
      itemId: a.itemId,
      choice: a.choice,
      correct: Boolean(correct),
      answer: item?.answer ?? null,
      explanation: item?.explanation ?? null,
      stem: item?.stem ?? "",
    };
  });

  await prisma.quizAttempt.createMany({
    data: results.map((r) => ({
      studentId: auth.student.id,
      itemId: r.itemId,
      chosen: r.choice,
      correct: r.correct,
    })),
  });

  const score = results.filter((r) => r.correct).length;
  return ok({ score, total: results.length, results });
}
