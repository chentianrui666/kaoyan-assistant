import { z } from "zod";
import { prisma } from "@/lib/db";
import { requireStudent } from "@/lib/auth";
import { fail, ok } from "@/lib/api";

export const dynamic = "force-dynamic";

const FIELDS = ["school", "majorCode", "majorName", "grade", "gpa", "gpaRank", "region"] as const;

function completeness(s: {
  school: string | null;
  majorCode: string | null;
  majorName: string | null;
  grade: number | null;
  gpa: number | null;
  gpaRank: string | null;
  region: string | null;
}) {
  const filled = FIELDS.filter((f) => s[f] !== null && s[f] !== undefined);
  return {
    completeness: Math.round((filled.length / FIELDS.length) * 100) / 100,
    missingFields: FIELDS.filter((f) => s[f] === null || s[f] === undefined),
  };
}

export async function GET(req: Request) {
  const auth = await requireStudent(req);
  if (!auth.ok) return auth.response;
  const s = auth.student;
  return ok({
    id: s.id,
    nickname: s.nickname,
    school: s.school,
    majorCode: s.majorCode,
    majorName: s.majorName,
    grade: s.grade,
    gpa: s.gpa,
    gpaRank: s.gpaRank,
    region: s.region,
    ...completeness(s),
  });
}

const patchSchema = z.object({
  nickname: z.string().min(1).max(20).optional(),
  school: z.string().max(50).nullable().optional(),
  majorCode: z.string().regex(/^\d{4}$/, "专业代码必须是 4 位数字").nullable().optional(),
  majorName: z.string().max(50).nullable().optional(),
  grade: z.number().int().min(2018).max(2032).nullable().optional(),
  gpa: z.number().min(0).max(5).nullable().optional(),
  gpaRank: z.string().max(20).nullable().optional(),
  region: z.string().max(20).nullable().optional(),
});

export async function PATCH(req: Request) {
  const auth = await requireStudent(req);
  if (!auth.ok) return auth.response;

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return fail("INVALID_ARGUMENT", "请求体不是合法 JSON");
  }

  const parsed = patchSchema.safeParse(body);
  if (!parsed.success) {
    return fail("INVALID_ARGUMENT", parsed.error.issues[0]?.message ?? "参数不合法", {
      field: parsed.error.issues[0]?.path?.join("."),
    });
  }

  const s = await prisma.student.update({
    where: { id: auth.student.id },
    data: parsed.data,
  });

  return ok({
    id: s.id,
    nickname: s.nickname,
    school: s.school,
    majorCode: s.majorCode,
    majorName: s.majorName,
    grade: s.grade,
    gpa: s.gpa,
    gpaRank: s.gpaRank,
    region: s.region,
    ...completeness(s),
  });
}
