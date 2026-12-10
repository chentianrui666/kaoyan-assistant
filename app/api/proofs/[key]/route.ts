import { prisma } from "@/lib/db";

export const dynamic = "force-dynamic";

/**
 * 公开查验链接：/api/proofs/<随机键>。
 * 为什么不要登录：经历卡本身是分享出去的（/card/demo2026card 免登录可看），
 * 复试老师点开材料还得注册就没人会点。键是 28 位随机串，不可枚举，且不含姓名学号。
 * 只回二进制，不做任何 HTML 渲染，避免上传的文件变成钓鱼页。
 */
export async function GET(_req: Request, ctx: { params: Promise<{ key: string }> }) {
  const { key } = await ctx.params;
  if (!/^[a-z0-9]{16,40}$/.test(key)) {
    return new Response("not found", { status: 404 });
  }

  const file = await prisma.recordFile.findUnique({
    where: { fileKey: key },
    select: { fileName: true, mimeType: true, size: true, data: true },
  });
  if (!file) return new Response("材料不存在，或链接已失效", { status: 404 });

  const safeName = file.fileName.replace(/[^\w.\-\u4e00-\u9fa5]/g, "_") || "proof";
  const headers = new Headers({
    "Content-Type": file.mimeType,
    "Content-Length": String(file.size),
    "Content-Disposition": `inline; filename="${encodeURIComponent(safeName)}"; filename*=UTF-8''${encodeURIComponent(safeName)}`,
    // 材料里可能有姓名 / 学号，不放到共享缓存，也不让搜索引擎收录
    "Cache-Control": "private, max-age=300",
    "X-Robots-Tag": "noindex, nofollow",
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "no-referrer",
  });

  return new Response(new Uint8Array(file.data), { headers });
}
