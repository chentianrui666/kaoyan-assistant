import { z } from "zod";
import { prisma } from "@/lib/db";
import { requireStudent } from "@/lib/auth";
import { fail, ok } from "@/lib/api";

export const dynamic = "force-dynamic";

const schema = z.object({
  majorCode: z.string().regex(/^\d{4}$/, "专业代码必须是 4 位数字"),
  majorName: z.string().min(1),
  degreeType: z.enum(["ACADEMIC", "PROFESSIONAL"]).default("ACADEMIC"),
  examYear: z.number().int().min(2026).max(2032),
  regions: z.array(z.string().min(1)).min(1),
  estScore: z.number().int().min(200).max(500).nullable().optional(),
});

export async function POST(req: Request) {
  const auth = await requireStudent(req);
  if (!auth.ok) return auth.response;

  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return fail("INVALID_ARGUMENT", parsed.error.issues[0]?.message ?? "参数不合法");
  }

  const existing = await prisma.goal.findFirst({
    where: { studentId: auth.student.id, status: { in: ["DRAFT", "CONFIRMED"] } },
    orderBy: { createdAt: "desc" },
  });

  const data = { ...parsed.data, estScore: parsed.data.estScore ?? null };

  const goal = existing
    ? await prisma.goal.update({ where: { id: existing.id }, data })
    : await prisma.goal.create({ data: { studentId: auth.student.id, ...data } });

  return ok(goal, { status: existing ? 200 : 201 });
}
