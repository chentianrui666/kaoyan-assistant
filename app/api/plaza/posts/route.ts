import { z } from "zod";
import { prisma } from "@/lib/db";
import { requireStudent } from "@/lib/auth";
import { fail, ok } from "@/lib/api";

export const dynamic = "force-dynamic";

/**
 * 信息广场自发帖：
 *   学生账号 → 只能发 TEAMUP（组队请求）
 *   公司账号 → 只能发 RECRUIT（招聘信息）
 * 类型由服务端按身份决定，不接受客户端传入，防止两边串台。
 */

const schema = z.object({
  title: z.string().trim().min(2, "标题至少 2 个字").max(60, "标题最多 60 个字"),
  body: z.string().trim().min(5, "正文至少 5 个字").max(600, "正文最多 600 个字"),
  contact: z.string().trim().max(60).optional().nullable(),
  region: z.string().trim().max(20).optional().nullable(),
});

export async function GET(req: Request) {
  const auth = await requireStudent(req);
  if (!auth.ok) return auth.response;

  const url = new URL(req.url);
  const kind = url.searchParams.get("kind");
  const where = kind === "TEAMUP" || kind === "RECRUIT" ? { kind } : {};

  const posts = await prisma.plazaPost.findMany({
    where,
    orderBy: { createdAt: "desc" },
    take: 30,
  });

  return ok(posts);
}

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
    return fail("INVALID_ARGUMENT", parsed.error.issues[0]?.message ?? "参数不合法", {
      field: parsed.error.issues[0]?.path?.join("."),
    });
  }

  const isCompany = auth.student.accountType === "COMPANY";
  const kind = isCompany ? "RECRUIT" : "TEAMUP";

  const post = await prisma.plazaPost.create({
    data: {
      authorId: auth.student.id,
      authorName: isCompany
        ? auth.student.companyName ?? auth.student.nickname
        : auth.student.nickname,
      role: auth.student.accountType,
      kind,
      title: parsed.data.title,
      body: parsed.data.body,
      contact: parsed.data.contact?.trim() || null,
      region: parsed.data.region?.trim() || null,
    },
  });

  return ok(post);
}
