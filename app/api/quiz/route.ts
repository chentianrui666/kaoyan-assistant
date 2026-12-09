import { prisma } from "@/lib/db";
import { ok } from "@/lib/api";

export const dynamic = "force-dynamic";

const SUBJECTS = new Set(["MATH", "ENGLISH", "POLITICS", "DS"]);

/** 抽题：不返回答案，答完再判 */
export async function GET(req: Request) {
  const url = new URL(req.url);
  const subject = url.searchParams.get("subject") ?? "MATH";
  const limit = Math.min(20, Number(url.searchParams.get("limit") ?? 10) || 10);

  const rows = await prisma.quizItem.findMany({
    where: SUBJECTS.has(subject) ? { subject } : {},
  });

  const picked = [...rows].sort(() => Math.random() - 0.5).slice(0, limit);

  return ok({
    subject,
    total: picked.length,
    items: picked.map((q) => ({
      id: q.id,
      stem: q.stem,
      options: q.options as string[],
    })),
  });
}
