import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { COOKIE_OPTS, PROFILE_COOKIE, ROLE_COOKIE, TOKEN_COOKIE } from "@/lib/session";

export const dynamic = "force-dynamic";

/**
 * 续用已有身份。
 * 场景：cookie 里还有 ky_token（数据也都在），但「已登录」标记丢了
 * （换浏览器策略、清过站点数据、或者登录页还没走完表单）。
 * 这里按 token 查一次库，profiled 就直接补标记并回首页，避免在 /login 与 / 之间来回跳。
 */
export async function GET(req: Request) {
  const cookieHeader = req.headers.get("cookie") ?? "";
  let token: string | null = null;
  for (const part of cookieHeader.split(";")) {
    const [k, ...rest] = part.trim().split("=");
    if (k === TOKEN_COOKIE && rest.length) token = decodeURIComponent(rest.join("="));
  }

  const student = token
    ? await prisma.student.findUnique({ where: { token } }).catch(() => null)
    : null;

  if (!student?.profileDone) {
    return NextResponse.redirect(new URL("/login", req.url));
  }

  const res = NextResponse.redirect(new URL("/", req.url));
  res.cookies.set(TOKEN_COOKIE, student.token, COOKIE_OPTS);
  res.cookies.set(PROFILE_COOKIE, "1", COOKIE_OPTS);
  res.cookies.set(ROLE_COOKIE, student.accountType, COOKIE_OPTS);
  return res;
}
