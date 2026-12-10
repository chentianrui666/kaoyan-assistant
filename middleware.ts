import { NextResponse, type NextRequest } from "next/server";
import { PROFILE_COOKIE, ROLE_COOKIE, TOKEN_COOKIE } from "./lib/session";

/**
 * 两件事：
 * 1. 给每个浏览器发一个匿名身份（ky_token），登录接口成功后把它标成「已登录」；
 * 2. 没登录的人拦到 /login，不要一进来就看到空计划。
 *
 * 放行的三类请求：
 *   - 登录页与登录 / 退出接口
 *   - 健康检查、分享出去的卡片页（外面的人点开链接不该先注册）
 *   - 奖惩材料查验链接（卡片上的「查看材料」，键随机不可枚举）
 *   - 带 x-session-token 头的直连调用（自动化测试脚本与后续第三方接入）
 */
const PUBLIC_PREFIX = ["/login", "/api/auth", "/api/health", "/api/cards", "/card", "/api/proofs"];
const COMPANY_BLOCKED = ["/direction", "/plan"];

export function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;
  const existing = req.cookies.get(TOKEN_COOKIE)?.value;
  const token = existing ?? crypto.randomUUID();

  const attach = (res: NextResponse) => {
    if (!existing) {
      res.cookies.set(TOKEN_COOKIE, token, {
        path: "/",
        httpOnly: false,
        sameSite: "lax",
        maxAge: 60 * 60 * 24 * 365,
      });
    }
    return res;
  };

  const pass = () => {
    if (existing) return NextResponse.next();
    req.cookies.set(TOKEN_COOKIE, token);
    return attach(NextResponse.next({ request: { headers: req.headers } }));
  };

  const isPublic = PUBLIC_PREFIX.some(
    (p) => pathname === p || pathname.startsWith(`${p}/`),
  );
  if (isPublic) return pass();

  // /api/demo/login 是给测试脚本用的后端钩子，自己会下发身份，这里不再塞匿名 cookie
  if (pathname === "/api/demo/login") return NextResponse.next();

  const isApi = pathname.startsWith("/api/");
  const loggedIn =
    req.cookies.get(PROFILE_COOKIE)?.value === "1" ||
    Boolean(req.headers.get("x-session-token")?.trim());

  if (!loggedIn) {
    if (isApi) {
      return NextResponse.json(
        {
          error: { code: "UNAUTHENTICATED", message: "还没登录，先去 /login 选身份进入" },
          meta: { requestId: "req_gate" },
        },
        { status: 401 },
      );
    }
    const url = req.nextUrl.clone();
    url.pathname = "/login";
    url.search = "";
    return attach(NextResponse.redirect(url));
  }

  // 公司账号没有「定方向 / 我的计划」：错进就送回首页，避免看到空的学生视图
  if (
    req.cookies.get(ROLE_COOKIE)?.value === "COMPANY" &&
    COMPANY_BLOCKED.some((p) => pathname === p || pathname.startsWith(`${p}/`))
  ) {
    const url = req.nextUrl.clone();
    url.pathname = "/";
    url.search = "";
    return attach(NextResponse.redirect(url));
  }

  return pass();
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|uploads/).*)"],
};
