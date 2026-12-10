import { NextResponse } from "next/server";
import { PROFILE_COOKIE, ROLE_COOKIE, TOKEN_COOKIE } from "@/lib/session";

export const dynamic = "force-dynamic";

/**
 * 退出：清掉三类 cookie（身份 / 已登录标记 / 角色），回到登录页。
 * 不动 students 表，同一个 token 再登录会续上原有数据 ——
 * 测试版这样最省事，正式版要换成服务端会话失效。
 */
export async function POST(req: Request) {
  const res = NextResponse.json({ data: { ok: true }, meta: { requestId: "req_logout" } });
  for (const name of [TOKEN_COOKIE, PROFILE_COOKIE, ROLE_COOKIE]) {
    res.cookies.set(name, "", { path: "/", maxAge: 0 });
  }
  return res;
}

/** GET 方便在地址栏 / <a> 里直接点：清 cookie 后整页跳回登录页 */
export async function GET(req: Request) {
  const url = new URL("/login", req.url);
  const res = NextResponse.redirect(url);
  for (const name of [TOKEN_COOKIE, PROFILE_COOKIE, ROLE_COOKIE]) {
    res.cookies.set(name, "", { path: "/", maxAge: 0 });
  }
  return res;
}
