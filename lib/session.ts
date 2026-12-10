/**
 * 会话 cookie 的唯一定义处。
 * 不 import 任何东西：middleware 跑在 edge，不能把 prisma / node 模块带进去。
 */
export const TOKEN_COOKIE = "ky_token"; // 身份令牌，students.session_token
export const PROFILE_COOKIE = "ky_profile"; // "1" = 已走完登录页表单
export const ROLE_COOKIE = "ky_role"; // STUDENT / COMPANY，只用于前端与路由分流

export const COOKIE_OPTS = {
  path: "/",
  httpOnly: false as const,
  sameSite: "lax" as const,
  maxAge: 60 * 60 * 24 * 30,
};
