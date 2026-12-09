import { NextResponse, type NextRequest } from "next/server";

const TOKEN_COOKIE = "ky_token";

/**
 * 给每个浏览器发一个匿名身份，并让本次请求就能读到（request 与 response 各写一次）。
 * MVP 不做登录，清掉 cookie 等于换一个新账号。
 */
export function middleware(req: NextRequest) {
  // 演示登录这条路由自己会下发身份，中间件再塞一个匿名 cookie 会与它同名并存，
  // 浏览器取最后一个（匿名）→ 点了演示账号却还是空账号。
  if (req.nextUrl.pathname === "/api/demo/login") return NextResponse.next();

  const existing = req.cookies.get(TOKEN_COOKIE)?.value;
  if (existing) return NextResponse.next();

  const token = crypto.randomUUID();
  req.cookies.set(TOKEN_COOKIE, token);

  const res = NextResponse.next({ request: { headers: req.headers } });
  res.cookies.set(TOKEN_COOKIE, token, {
    path: "/",
    httpOnly: false,
    sameSite: "lax",
    maxAge: 60 * 60 * 24 * 365,
  });
  return res;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|uploads/).*)"],
};
