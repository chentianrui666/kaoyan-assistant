import { prisma } from "@/lib/db";
import { requireStudent } from "@/lib/auth";
import { fail, ok } from "@/lib/api";
import { buildCard, cardSummary } from "@/lib/rules/card";

export const dynamic = "force-dynamic";

function slug() {
  const chars = "abcdefghijkmnpqrstuvwxyz23456789";
  let s = "";
  for (let i = 0; i < 10; i++) s += chars[Math.floor(Math.random() * chars.length)];
  return s;
}

export async function POST(req: Request) {
  const auth = await requireStudent(req);
  if (!auth.ok) return auth.response;

  const body = (await req.json().catch(() => ({}))) as { titleHint?: string };
  const student = auth.student;

  const tasks = await prisma.task.findMany({
    where: { studentId: student.id, status: "DONE" },
    include: {
      deliverables: { include: { evidences: { orderBy: { confirmedAt: "asc" } } } },
    },
    orderBy: { completedAt: "desc" },
  });

  const { items, skipped } = buildCard(
    tasks.map((t) => ({
      id: t.id,
      title: t.title,
      kind: t.kind,
      completedAt: t.completedAt,
      deliverables: t.deliverables.map((d) => ({
        id: d.id,
        title: d.title,
        kind: d.kind,
        evidences: d.evidences.map((e) => ({
          confirmerName: e.confirmerName,
          confirmerRole: e.confirmerRole,
          confirmedAt: e.confirmedAt,
        })),
      })),
    })),
  );

  const title = body?.titleHint?.trim() || `${new Date().getFullYear()} 年 · 考研准备记录`;
  const summary = cardSummary(items, skipped);

  const card = await prisma.experienceCard.create({
    data: {
      studentId: student.id,
      title,
      summary,
      items: items as object,
      shareSlug: slug(),
    },
  });

  return ok(
    {
      id: card.id,
      title: card.title,
      summary: card.summary,
      shareSlug: card.shareSlug,
      itemCount: items.length,
      skipped: skipped.map((s) => ({ taskId: s.taskId, title: s.title, reason: s.reason })),
    },
    { status: 201, degraded: true, source: "rule" },
  );
}
