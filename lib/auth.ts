import { cookies } from "next/headers";
import type { Student } from "@prisma/client";
import { prisma } from "./db";
import { fail } from "./api";
import { TOKEN_COOKIE } from "./session";

export { TOKEN_COOKIE };

/**
 * 取同名 cookie 中的「最后一个」。
 * 原因：演示登录会二次下发 ky_token，浏览器按写入顺序追加，
 * 后写的才代表用户当前身份；取第一个会把人认成匿名用户。
 */
function tokenFromCookieHeader(cookieHeader: string | null): string | null {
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
 * 查不到就建一条。MVP 没有注册流程，打开即用；
 * Phase 2 接学校统一身份时，只改这一个函数。
 */
export async function getOrCreateStudent(token: string): Promise<Student> {
  const existing = await prisma.student.findUnique({ where: { token } });
  if (existing) return existing;
  return prisma.student.create({ data: { token, nickname: "同学" } });
}

export type AuthResult =
  | { ok: true; student: Student }
  | { ok: false; response: Response };

/** 接口用：请求头优先，其次 cookie */
export async function requireStudent(req: Request): Promise<AuthResult> {
  const token =
    req.headers.get("x-session-token")?.trim() ||
    tokenFromCookieHeader(req.headers.get("cookie"));
  if (!token) {
    return { ok: false, response: fail("UNAUTHENTICATED", "缺少身份标识，刷新页面即可") };
  }
  const student = await getOrCreateStudent(token);
  return { ok: true, student };
}

/** 页面用：只读 cookie，不新造 cookie（由 middleware 负责写） */
export async function pageStudent(): Promise<Student | null> {
  const store = await cookies();
  const token = store.get(TOKEN_COOKIE)?.value;
  if (!token) return null;
  try {
    return await getOrCreateStudent(token);
  } catch {
    return null;
  }
}
