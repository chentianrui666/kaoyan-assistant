import { z } from "zod";
import { prisma } from "@/lib/db";
import { requireStudent } from "@/lib/auth";
import { fail, ok } from "@/lib/api";

export const dynamic = "force-dynamic";

const STATUS = ["TODO", "DOING", "DONE", "SKIPPED"] as const;
const KIND = ["GPA", "COMPETITION", "RESEARCH", "INTERNSHIP", "MATERIAL"] as const;

export async function GET(req: Request) {
  const auth = await requireStudent(req);
  if (!auth.ok) return auth.response;

  const url = new URL(req.url);
  const status = url.searchParams.get("status");
  const kind = url.searchParams.get("kind");
  const dueBefore = url.searchParams.get("dueBefore");

  if (status && !STATUS.includes(status as (typeof STATUS)[number])) {
    return fail("INVALID_ARGUMENT", "status 取值不合法");
  }

  const items = await prisma.task.findMany({
    where: {
      studentId: auth.student.id,
      ...(status ? { status: status as (typeof STATUS)[number] } : {}),
      ...(kind ? { kind: kind as (typeof KIND)[number] } : {}),
      ...(dueBefore ? { dueDate: { lte: new Date(dueBefore) } } : {}),
    },
    orderBy: [{ dueDate: "asc" }, { createdAt: "desc" }],
    include: {
      logs: { orderBy: { loggedAt: "desc" }, take: 1 },
      deliverables: { include: { evidences: true } },
    },
  });

  return ok({
    items: items.map((t) => ({
      id: t.id,
      title: t.title,
      kind: t.kind,
      priority: t.priority,
      dueDate: t.dueDate?.toISOString() ?? null,
      status: t.status,
      daysLeft: t.dueDate
        ? Math.ceil((t.dueDate.getTime() - Date.now()) / (1000 * 60 * 60 * 24))
        : null,
      logCount: t.logs.length,
      hasDeliverable: t.deliverables.length > 0,
      hasEvidence: t.deliverables.some((d) => d.evidences.length > 0),
    })),
    nextCursor: null,
  });
}

const createSchema = z.object({
  title: z.string().trim().min(1, "任务标题不能为空").max(80),
  detail: z.string().max(1000).optional(),
  kind: z.enum(KIND).default("MATERIAL"),
  priority: z.number().int().min(1).max(3).default(2),
  dueDate: z.string().datetime({ offset: true }).optional(),
  planItemId: z.string().optional(),
});

export async function POST(req: Request) {
  const auth = await requireStudent(req);
  if (!auth.ok) return auth.response;

  const parsed = createSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return fail("INVALID_ARGUMENT", parsed.error.issues[0]?.message ?? "参数不合法", {
      field: parsed.error.issues[0]?.path?.join("."),
    });
  }

  const goal = await prisma.goal.findFirst({
    where: { studentId: auth.student.id, status: { in: ["DRAFT", "CONFIRMED"] } },
    orderBy: { createdAt: "desc" },
  });

  const task = await prisma.task.create({
    data: {
      studentId: auth.student.id,
      goalId: goal?.id ?? null,
      planItemId: parsed.data.planItemId ?? null,
      title: parsed.data.title,
      detail: parsed.data.detail ?? null,
      kind: parsed.data.kind,
      priority: parsed.data.priority,
      dueDate: parsed.data.dueDate ? new Date(parsed.data.dueDate) : null,
    },
  });

  return ok(task, { status: 201 });
}
