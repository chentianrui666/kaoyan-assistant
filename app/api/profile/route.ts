import { z } from "zod";
import type { Prisma, Student } from "@prisma/client";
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

/** 页面与接口共用的一份「我的信息」序列化，避免两处字段漂移 */
function serialize(s: Student) {
  return {
    id: s.id,
    accountType: s.accountType,
    nickname: s.nickname,
    school: s.school,
    majorCode: s.majorCode,
    majorName: s.majorName,
    grade: s.grade,
    gpa: s.gpa,
    gpaRank: s.gpaRank,
    region: s.region,
    contactName: s.contactName,
    phone: s.phone,
    gradeLabel: s.gradeLabel,
    targetMajor: s.targetMajor,
    companyName: s.companyName,
    companyTitle: s.companyTitle,
    companyEmail: s.companyEmail,
    licenseNo: s.licenseNo,
    proofName: s.proofName,
    verifyStatus: s.verifyStatus,
    createdAt: s.createdAt,
    ...completeness(s),
  };
}

export async function GET(req: Request) {
  const auth = await requireStudent(req);
  if (!auth.ok) return auth.response;
  return ok(serialize(auth.student));
}

const patchSchema = z.object({
  // 学生
  nickname: z.string().min(1).max(20).optional(),
  school: z.string().max(50).nullable().optional(),
  majorCode: z.string().regex(/^\d{4}$/, "专业代码必须是 4 位数字").nullable().optional(),
  majorName: z.string().max(50).nullable().optional(),
  grade: z.number().int().min(2018).max(2032).nullable().optional(),
  gpa: z.number().min(0).max(5).nullable().optional(),
  gpaRank: z.string().max(20).nullable().optional(),
  gradeLabel: z.string().max(10).nullable().optional(),
  targetMajor: z.string().max(50).nullable().optional(),
  phone: z.string().max(20).nullable().optional(),
  // 学生 / 公司共用
  contactName: z.string().max(20).nullable().optional(),
  region: z.string().max(20).nullable().optional(),
  // 公司
  companyName: z.string().max(60).nullable().optional(),
  companyTitle: z.string().max(30).nullable().optional(),
  companyEmail: z.string().max(60).nullable().optional(),
  licenseNo: z.string().max(30).nullable().optional(),
  proofName: z.string().max(120).nullable().optional(),
});

/** 按身份限制可改字段：学生改不了公司资料，公司改不了学生学籍 */
const STUDENT_FIELDS = [
  "nickname",
  "school",
  "majorCode",
  "majorName",
  "grade",
  "gpa",
  "gpaRank",
  "region",
  "contactName",
  "phone",
  "gradeLabel",
  "targetMajor",
] as const;

const COMPANY_FIELDS = [
  "companyName",
  "contactName",
  "companyTitle",
  "companyEmail",
  "licenseNo",
  "proofName",
  "region",
] as const;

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

  const isCompany = auth.student.accountType === "COMPANY";
  const allowed = new Set<string>(isCompany ? COMPANY_FIELDS : STUDENT_FIELDS);
  const data: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(parsed.data)) {
    if (allowed.has(k)) data[k] = v;
  }
  if (Object.keys(data).length === 0) {
    return fail(
      "INVALID_ARGUMENT",
      isCompany ? "没有可保存的公司资料字段" : "没有可保存的学生资料字段",
    );
  }

  // 公司名是门面：改了公司名，导航与首页问候用的 nickname 跟着走
  if (isCompany && typeof data.companyName === "string" && data.companyName.trim()) {
    data.nickname = data.companyName.trim();
  }

  const s = await prisma.student.update({
    where: { id: auth.student.id },
    data: data as Prisma.StudentUpdateInput,
  });
  return ok(serialize(s));
}
