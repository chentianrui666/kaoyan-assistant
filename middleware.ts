import { NextResponse, type NextRequest } from "next/server";

const TOKEN_COOKIE = "ky_token";

/**
 * 给每个浏览器发一个匿名身份，并让本次请求就能读到（request 与 response 各写一次）。
 * MVP 不做登录，清掉 cookie 等于换一个新账号。
 */
export function middleware(req: NextRequest) {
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
