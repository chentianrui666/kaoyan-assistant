import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { COOKIE_OPTS, PROFILE_COOKIE, ROLE_COOKIE, TOKEN_COOKIE } from "@/lib/session";
import { fail } from "@/lib/api";

export const dynamic = "force-dynamic";

/** 取同名 cookie 里最后一个（浏览器按写入顺序追加，后写的才是当前身份） */
function tokenFromHeader(cookieHeader: string | null): string | null {
  if (!cookieHeader) return null;
  let found: string | null = null;
  for (const part of cookieHeader.split(";")) {
    const [k, ...rest] = part.trim().split("=");
    if (k !== TOKEN_COOKIE) continue;
    const v = decodeURIComponent(rest.join("="));
    if (v) found = v;
  }
  return found;
}

/**
 * 测试版登录：填了就能进，不做账号密码、不做短信验证、不校验资质。
 * 目的只有一个 —— 让「学生 / 公司」两条线各自拿到一份基本资料，
 * 后面的页面才知道该给谁看什么。真校验留给 Phase 2（学校统一身份 / 工商核验）。
 */
const bodySchema = z.object({
  role: z.enum(["STUDENT", "COMPANY"]),
  // 学生
  name: z.string().trim().max(20).optional(),
  school: z.string().trim().max(50).optional(),
  gradeLabel: z.string().trim().max(10).optional(),
  majorName: z.string().trim().max(30).optional(),
  phone: z.string().trim().max(20).optional(),
  targetRegion: z.string().trim().max(20).optional(),
  // 公司
  companyName: z.string().trim().max(60).optional(),
  contactName: z.string().trim().max(20).optional(),
  companyTitle: z.string().trim().max(30).optional(),
  companyEmail: z.string().trim().max(60).optional(),
  licenseNo: z.string().trim().max(40).optional(),
  proofName: z.string().trim().max(120).optional(),
});

export async function POST(req: Request) {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return fail("INVALID_ARGUMENT", "请求体不是合法 JSON");
  }

  const parsed = bodySchema.safeParse(body);
  if (!parsed.success) {
    return fail("INVALID_ARGUMENT", parsed.error.issues[0]?.message ?? "参数不合法");
  }
  const v = parsed.data;

  const token = tokenFromHeader(req.headers.get("cookie")) ?? crypto.randomUUID();
  const isCompany = v.role === "COMPANY";

  // 昵称是必填列：学生用姓名，公司用公司名，都空就给个中性默认值
  const nickname = isCompany
    ? v.companyName || v.contactName || "公司账号"
    : v.name || "同学";

  const data = isCompany
    ? {
        accountType: "COMPANY" as const,
        profileDone: true,
        nickname,
        contactName: v.contactName || v.name || null,
        phone: v.phone || null,
        companyName: v.companyName || null,
        companyTitle: v.companyTitle || null,
        companyEmail: v.companyEmail || null,
        licenseNo: v.licenseNo || null,
        proofName: v.proofName || null,
        // 测试版一律「待核验」，不做真实资质审核
        verifyStatus: "PENDING",
      }
    : {
        accountType: "STUDENT" as const,
        profileDone: true,
        nickname,
        contactName: v.name || null,
        phone: v.phone || null,
        school: v.school || null,
        gradeLabel: v.gradeLabel || null,
        majorName: v.majorName || null,
        region: v.targetRegion || null,
      };

  const student = await prisma.student.upsert({
    where: { token },
    create: { token, ...data },
    update: data,
  });

  const res = NextResponse.json({
    data: {
      role: student.accountType,
      profileDone: true,
      nickname: student.nickname,
      // 只回显要展示的字段，不把整行数据丢给前端
      summary: isCompany
        ? [student.companyName, student.companyTitle].filter(Boolean).join(" · ")
        : [student.school, student.gradeLabel, student.majorName].filter(Boolean).join(" · "),
    },
    meta: { requestId: "req_login" },
  });

  res.cookies.set(TOKEN_COOKIE, token, COOKIE_OPTS);
  res.cookies.set(PROFILE_COOKIE, "1", COOKIE_OPTS);
  res.cookies.set(ROLE_COOKIE, student.accountType, COOKIE_OPTS);
  return res;
}
