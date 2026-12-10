import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { COOKIE_OPTS, PROFILE_COOKIE, ROLE_COOKIE, TOKEN_COOKIE } from "@/lib/session";

export const dynamic = "force-dynamic";

/**
 * 内部测试入口（界面上已经不再展示「演示账号」）：
 * 把浏览器切到种子里的演示学生「林晓」，供 check:cases / check:chain / 截图脚本复用同一份数据。
 * 账号靠 students.is_demo 标记取，不在代码里写死 token。
 */
export async function GET(req: Request) {
  const demo = await prisma.student
    .findFirst({ where: { isDemo: true }, orderBy: { createdAt: "asc" } })
    .catch(() => null);

  if (!demo) {
    // 没跑过 db:seed 就直接回登录页，别把一个空身份塞进 cookie
    return NextResponse.redirect(new URL("/login", req.url));
  }

  const res = NextResponse.redirect(new URL("/", req.url));
  res.cookies.set(TOKEN_COOKIE, demo.token, COOKIE_OPTS);
  res.cookies.set(PROFILE_COOKIE, "1", COOKIE_OPTS);
  res.cookies.set(ROLE_COOKIE, demo.accountType, COOKIE_OPTS);
  return res;
}
