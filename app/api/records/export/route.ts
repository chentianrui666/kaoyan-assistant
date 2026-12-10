import { NextResponse } from "next/server";
import { requireStudent } from "@/lib/auth";
import { fail } from "@/lib/api";
import { listRecords } from "@/lib/records-db";
import { buildExportModel, renderExportHtml, renderExportMarkdown } from "@/lib/records-export";
import { composeNarrative } from "@/lib/records-ai";

export const dynamic = "force-dynamic";

function originOf(req: Request) {
  const h = req.headers;
  const proto = (h.get("x-forwarded-proto") ?? new URL(req.url).protocol.replace(":", "")).split(",")[0].trim();
  const host = (h.get("x-forwarded-host") ?? h.get("host") ?? new URL(req.url).host).split(",")[0].trim();
  return `${proto}://${host}`;
}

/**
 * 一键导出奖惩一览。
 *
 * 三种出口：
 *   ?format=html            → 新标签页预览（带打印按钮，浏览器另存为 PDF）
 *   ?format=html&print=1    → 打开即弹打印框（「一键导出」按钮走这条）
 *   ?format=md&download=1   → 下载 Markdown，留着继续改
 *
 * 为什么不在这里直接吐 PDF：Serverless 里渲染中文 PDF 要么装 puppeteer（几十 MB、
 * 冷启动十几秒），要么装字体包，两条都会把部署搞脆。A4 版心 + 打印样式交给浏览器，
 * 拿到的就是矢量 PDF，字数可选、复制不乱码。
 */
export async function GET(req: Request) {
  const auth = await requireStudent(req);
  if (!auth.ok) return auth.response;

  const s = auth.student;
  if (s.accountType !== "STUDENT") {
    return fail("INVALID_ARGUMENT", "公司账号没有奖惩记录，无法导出");
  }

  const url = new URL(req.url);
  const format = url.searchParams.get("format") === "md" ? "md" : "html";
  const download = url.searchParams.get("download") === "1";
  const autoPrint = url.searchParams.get("print") === "1";

  const { items, ready } = await listRecords(s.id);
  if (!ready) {
    return fail("UNSUPPORTED", "奖惩表还没建好（缺少数据库迁移），暂时不能导出");
  }

  const narrative = await composeNarrative(items);
  const model = buildExportModel({
    profile: {
      name: s.nickname?.trim() || s.contactName || "同学",
      school: s.school,
      major: s.majorName,
      grade: s.gradeLabel,
      phone: s.phone,
    },
    items,
    narrative,
    origin: originOf(req),
  });

  const body = format === "md" ? renderExportMarkdown(model) : renderExportHtml(model, { autoPrint });
  const ext = format === "md" ? "md" : "html";
  const filename = `${model.fileBase}.${ext}`;

  return new NextResponse(body, {
    status: 200,
    headers: {
      "Content-Type": format === "md" ? "text/markdown; charset=utf-8" : "text/html; charset=utf-8",
      // 含姓名与联系方式：不进任何共享缓存、不被搜索引擎收录
      "Cache-Control": "private, no-store",
      "X-Robots-Tag": "noindex",
      "X-Content-Type-Options": "nosniff",
      "Content-Disposition": `${download ? "attachment" : "inline"}; filename="records.${ext}"; filename*=UTF-8''${encodeURIComponent(filename)}`,
    },
  });
}
