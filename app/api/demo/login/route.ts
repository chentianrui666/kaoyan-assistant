import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";

export const dynamic = "force-dynamic";

const DEMO_TOKEN = "demo-token-2026";

/** 演示用：一键切到有完整数据的账号，省得现场聊四轮 */
export async function GET(req: Request) {
  const student = await prisma.student.findUnique({ where: { token: DEMO_TOKEN } });
  const res = NextResponse.redirect(new URL(student ? "/" : "/?demo=missing", req.url));
  if (student) {
    // 先清掉 middleware 下发的那份匿名 cookie，避免同名 cookie 并存时认错人
    res.cookies.delete("ky_token");
    res.cookies.set("ky_token", DEMO_TOKEN, {
      path: "/",
      httpOnly: false,
      sameSite: "lax",
      maxAge: 60 * 60 * 24 * 7,
    });
  }
  return res;
}
